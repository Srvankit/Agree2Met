import { Router } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { betaAuthController } from '../controllers/beta-auth.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import {
  authRateLimiter,
  loginRateLimiter,
  passwordResetRateLimiter,
} from '../middlewares/rate-limiter.middleware.js';

export const betaAuthRouter = Router();

betaAuthRouter.get('/registration-config', authRateLimiter, betaAuthController.getRegistrationConfig);
betaAuthRouter.get('/registration-mode', authRateLimiter, betaAuthController.getRegistrationConfig);
betaAuthRouter.post('/register', authRateLimiter, betaAuthController.register);
betaAuthRouter.post('/login', loginRateLimiter, authController.login);
betaAuthRouter.post('/refresh-token', authRateLimiter, authController.refreshToken);
betaAuthRouter.post('/verify-email', authRateLimiter, authController.verifyEmail);
betaAuthRouter.post('/resend-verification', authRateLimiter, betaAuthController.resendVerification);
betaAuthRouter.post('/forgot-password', passwordResetRateLimiter, betaAuthController.forgotPassword);
betaAuthRouter.post('/reset-password', passwordResetRateLimiter, betaAuthController.resetPassword);

// Google OAuth 2.0 / OIDC (Authorization Code + PKCE S256 + state + nonce)
betaAuthRouter.get('/oauth/google/start', authRateLimiter, betaAuthController.startGoogleOAuth);
betaAuthRouter.get('/oauth/google/callback', authRateLimiter, betaAuthController.handleGoogleCallback);

// Authenticated routes
betaAuthRouter.post('/logout', authenticate, authController.logout);
betaAuthRouter.get('/me', authenticate, authController.getMe);
betaAuthRouter.get('/sessions', authenticate, authController.getSessions);
betaAuthRouter.delete('/sessions/:id', authenticate, authController.revokeSession);
betaAuthRouter.get('/identities', authenticate, betaAuthController.listIdentities);
betaAuthRouter.post('/oauth/google/link/start', authenticate, authRateLimiter, betaAuthController.startGoogleLink);
betaAuthRouter.delete('/oauth/google/link', authenticate, betaAuthController.unlinkGoogle);
betaAuthRouter.put('/password', authenticate, betaAuthController.setOrChangePassword);
betaAuthRouter.delete('/account', authenticate, betaAuthController.deleteAccountWithCleanup);

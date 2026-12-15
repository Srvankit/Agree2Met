import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as api from '../services/api';
import { agreementsService } from '../services/agreementsService';
import { signingService } from '../services/signingService';

describe('Phase 7 Collaboration & Signing Services', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('VITE_APP_MODE', 'real');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('agreementsService collaboration methods', () => {
    it('sends agreement for signature via POST /agreements/:id/send', async () => {
      const mockResult = {
        agreement: { id: 'agr-1', status: 'AWAITING_SIGNATURES' },
        invitationsSent: 2,
        totalSigners: 2,
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockResult,
      });

      const res = await agreementsService.sendAgreementForSignature(
        'agr-1',
        { expiresInDays: 14, customMessage: 'Please review and sign.' },
        'org-corp'
      );

      expect(res).toEqual(mockResult);
      expect(spy).toHaveBeenCalledWith('/agreements/agr-1/send', {
        method: 'POST',
        headers: { 'X-Organization-ID': 'org-corp' },
        body: { expiresInDays: 14, customMessage: 'Please review and sign.' },
      });
    });

    it('retrieves live signing status via GET /agreements/:id/signing-status', async () => {
      const mockStatus = {
        agreementId: 'agr-1',
        status: 'AWAITING_SIGNATURES',
        totalSignersCount: 2,
        completedSignersCount: 1,
        participants: [
          {
            id: 'party-1',
            name: 'Alice',
            email: 'alice@example.com',
            role: 'SIGNER',
            signingSequence: 1,
            status: 'SIGNED',
            canResend: false,
            cooldownRemainingSeconds: 0,
          },
          {
            id: 'party-2',
            name: 'Bob',
            email: 'bob@example.com',
            role: 'SIGNER',
            signingSequence: 2,
            status: 'SENT',
            canResend: true,
            cooldownRemainingSeconds: 0,
          },
        ],
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockStatus,
      });

      const res = await agreementsService.getSigningStatus('agr-1', 'org-corp');
      expect(res).toEqual(mockStatus);
      expect(spy).toHaveBeenCalledWith('/agreements/agr-1/signing-status', {
        method: 'GET',
        headers: { 'X-Organization-ID': 'org-corp' },
      });
    });

    it('resends an invitation via POST /agreements/:id/invitations/:partyId/resend', async () => {
      const mockRes = {
        invitation: { id: 'party-2', resentAt: new Date().toISOString() },
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockRes,
      });

      const res = await agreementsService.resendInvitation('agr-1', 'party-2', 'org-corp');
      expect(res).toEqual(mockRes);
      expect(spy).toHaveBeenCalledWith('/agreements/agr-1/invitations/party-2/resend', {
        method: 'POST',
        headers: { 'X-Organization-ID': 'org-corp' },
      });
    });

    it('revokes an invitation via DELETE /agreements/:id/invitations/:partyId', async () => {
      const mockRes = {
        success: true,
        message: 'Invitation revoked',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockRes,
      });

      const res = await agreementsService.revokeInvitation('agr-1', 'party-2', 'org-corp');
      expect(res).toEqual(mockRes);
      expect(spy).toHaveBeenCalledWith('/agreements/agr-1/invitations/party-2', {
        method: 'DELETE',
        headers: { 'X-Organization-ID': 'org-corp' },
      });
    });

    it('cancels an agreement via POST /agreements/:id/cancel', async () => {
      const mockRes = {
        agreement: { id: 'agr-1', status: 'CANCELLED' },
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockRes,
      });

      const res = await agreementsService.cancelAgreement('agr-1', 'Negotiations failed', 'org-corp');
      expect(res).toEqual(mockRes);
      expect(spy).toHaveBeenCalledWith('/agreements/agr-1/cancel', {
        method: 'POST',
        headers: { 'X-Organization-ID': 'org-corp' },
        body: { reason: 'Negotiations failed' },
      });
    });
  });

  describe('signingService public methods', () => {
    it('opens a signing session via POST /signing/open', async () => {
      const mockSession = {
        participantId: 'part-1',
        name: 'Bob Ross',
        email: 'bob@example.com',
        role: 'SIGNER',
        status: 'SENT',
        signingSequence: 1,
        requiresAccessCode: false,
        hasConsented: false,
        hasSigned: false,
        document: {
          id: 'agr-1',
          referenceNumber: 'A2M-001',
          title: 'Consulting Contract',
          clauses: [],
          parties: [],
        },
        consentText: 'I consent to transact electronically and to apply my electronic signature to this document.',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: { session: mockSession },
      });

      const res = await signingService.openSigning('token-hex-1234', '123456');
      expect(res).toEqual(mockSession);
      expect(spy).toHaveBeenCalledWith('/signing/open', {
        method: 'POST',
        headers: { 'X-Signing-Token': 'token-hex-1234' },
        body: { token: 'token-hex-1234', accessCode: '123456' },
      });
    });

    it('records electronic consent via POST /signing/consent', async () => {
      const mockConsent = {
        success: true,
        consentedAt: '2026-11-29T12:00:00Z',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockConsent,
      });

      const res = await signingService.giveConsent('token-hex-1234');
      expect(res).toEqual(mockConsent);
      expect(spy).toHaveBeenCalledWith('/signing/consent', {
        method: 'POST',
        headers: { 'X-Signing-Token': 'token-hex-1234' },
        body: { token: 'token-hex-1234' },
      });
    });

    it('submits a drawn signature via POST /signing/sign', async () => {
      const mockSignResult = {
        success: true,
        status: 'COMPLETED',
        signedAt: '2026-11-29T12:05:00Z',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockSignResult,
      });

      const res = await signingService.signDocument({
        token: 'token-hex-1234',
        signatureType: 'DRAWN',
        signatureImageBase64: 'data:image/png;base64,iVBORw0KGgo...',
      });

      expect(res).toEqual(mockSignResult);
      expect(spy).toHaveBeenCalledWith('/signing/sign', {
        method: 'POST',
        headers: { 'X-Signing-Token': 'token-hex-1234' },
        body: {
          token: 'token-hex-1234',
          signatureType: 'DRAWN',
          signatureData: 'data:image/png;base64,iVBORw0KGgo...',
        },
      });
    });

    it('declines signing with reason via POST /signing/decline', async () => {
      const mockDeclineResult = {
        success: true,
        status: 'REJECTED',
        declinedAt: '2026-11-29T12:10:00Z',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockDeclineResult,
      });

      const res = await signingService.declineDocument('token-hex-1234', 'Disagree with indemnification clause.');
      expect(res).toEqual(mockDeclineResult);
      expect(spy).toHaveBeenCalledWith('/signing/decline', {
        method: 'POST',
        headers: { 'X-Signing-Token': 'token-hex-1234' },
        body: { token: 'token-hex-1234', reason: 'Disagree with indemnification clause.' },
      });
    });

    it('submits a reviewer decision via POST /signing/review', async () => {
      const mockReviewResult = {
        success: true,
        decision: 'APPROVED',
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockReviewResult,
      });

      const res = await signingService.submitReview('token-hex-1234', 'APPROVED', 'Looks good to proceed.');
      expect(res).toEqual(mockReviewResult);
      expect(spy).toHaveBeenCalledWith('/signing/review', {
        method: 'POST',
        headers: { 'X-Signing-Token': 'token-hex-1234' },
        body: { token: 'token-hex-1234', decision: 'APPROVED', comment: 'Looks good to proceed.' },
      });
    });

    it('obtains presigned download URL for executed document via POST /signing/download', async () => {
      const mockDownload = {
        downloadUrl: 'https://storage.local/presigned-executed.pdf?sig=xyz',
        expiresIn: 300,
      };

      const spy = vi.spyOn(api, 'request').mockResolvedValueOnce({
        success: true,
        data: mockDownload,
      });

      const res = await signingService.downloadDocument('token-hex-1234');
      expect(res).toEqual(mockDownload);
      expect(spy).toHaveBeenCalledWith('/signing/download', {
        method: 'POST',
        headers: { 'X-Signing-Token': 'token-hex-1234' },
        body: { token: 'token-hex-1234' },
      });
    });
  });
});

/**
 * Agree2Met — Frontend Signing Portal Service
 *
 * Provides real and mock support for opening signing sessions via public token,
 * validating access codes, giving affirmative electronic consent, submitting
 * signatures (drawn, typed, or uploaded), declining to sign, submitting reviews,
 * and downloading executed documents.
 */

import { request, ApiError } from './api';
import { isServiceReal } from './serviceMode';
import { load as loadMock, persist as persistMock, appendAudit } from './mock/index';

export interface SigningDocumentClause {
  id: string;
  sectionNumber: string;
  title: string;
  content: string;
  displayOrder: number;
}

export interface SigningDocumentParty {
  id: string;
  name: string;
  role: string;
  companyName?: string;
  status?: string;
}

export interface SigningDocumentSnapshot {
  id: string;
  referenceNumber: string;
  title: string;
  description?: string;
  category?: { id: string; name: string };
  effectiveDate?: string;
  expirationDate?: string;
  paymentTerms?: any;
  clauses: SigningDocumentClause[];
  parties: SigningDocumentParty[];
}

export interface SigningSession {
  participantId: string;
  name: string;
  email: string;
  role: string;
  status: string;
  agreementStatus?: string;
  signingSequence: number;
  requiresAccessCode?: boolean;
  partyName?: string;
  agreementTitle?: string;
  hasConsented?: boolean;
  hasSigned?: boolean;
  finalizingDocument?: boolean;
  contentHash?: string;
  attachments?: Array<{
    id: string;
    sanitizedFilename: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256: string;
    scanStatus: string;
  }>;
  document: SigningDocumentSnapshot;
  consentText: string;
  identityNotice?: string;
  signatureRecordNotice?: string;
}

export interface SignDocumentPayload {
  token: string;
  signatureType: 'DRAWN' | 'TYPED' | 'UPLOADED';
  typedName?: string;
  signatureData?: string;
  signatureImageBase64?: string;
  documentHash?: string;
  fontId?: string;
}

const DEFAULT_CONSENT_TEXT =
  'I consent to transact electronically and to apply my electronic signature to this document.';
const DEFAULT_IDENTITY_NOTICE =
  'Signer identity is established by access to the invitation sent to their email address (and an access code where used). Agree2Met does not independently verify identity.';
const DEFAULT_RECORD_NOTICE =
  'This is a basic electronic signature record, not a certificate-based digital signature; legal validity depends on jurisdiction and document type.';

export const signingService = {
  isReal(): boolean {
    return isServiceReal('signing') || isServiceReal('agreements-signing');
  },

  async openSigning(token: string, accessCode?: string): Promise<SigningSession> {
    if (!this.isReal()) {
      const mockData = loadMock();
      const ag =
        (mockData.agreements || []).find((a: any) => a.token === token || a.id === token) ||
        mockData.agreements?.[0];
      if (!ag || token === 'invalid') {
        throw new ApiError(
          'This link is no longer valid. Check your latest email from Agree2Met or ask the sender to resend.',
          404,
          'INVALID_LINK'
        );
      }

      const party = ag.parties?.[0] || {
        name: 'Counterparty Signer',
        email: 'signer@example.com',
        role: 'SIGNER',
      };
      return {
        participantId: party.id || 'mock-participant-1',
        name: party.name,
        email: party.email,
        role: party.role || 'SIGNER',
        status: party.signed ? 'SIGNED' : 'SENT',
        agreementStatus: String(ag.status || '').toUpperCase().replace(/\s+/g, '_'),
        signingSequence: 1,
        requiresAccessCode: false,
        hasConsented: false,
        hasSigned: !!party.signed,
        finalizingDocument: false,
        contentHash: 'mock-hash',
        document: {
          id: ag.id,
          referenceNumber: ag.referenceNumber || `A2M-${ag.id}`,
          title: ag.title,
          description: ag.description,
          category: { id: 'mock-cat', name: ag.category || 'Standard' },
          effectiveDate: ag.created,
          expirationDate: ag.deadline,
          paymentTerms: ag.paymentTerms || null,
          clauses: (ag.clauses || []).map((c: any, idx: number) => ({
            id: `c-${idx}`,
            sectionNumber: `${idx + 1}.0`,
            title: c.title || `Clause ${idx + 1}`,
            content: c.text || c.content || '',
            displayOrder: idx + 1,
          })),
          parties: (ag.parties || []).map((p: any, idx: number) => ({
            id: p.id || `p-${idx}`,
            name: p.name,
            role: p.role || 'SIGNER',
            companyName: p.companyName,
            status: p.signed ? 'SIGNED' : 'PENDING',
          })),
        },
        consentText: DEFAULT_CONSENT_TEXT,
        identityNotice: DEFAULT_IDENTITY_NOTICE,
        signatureRecordNotice: DEFAULT_RECORD_NOTICE,
      };
    }

    const res = await request<{ data: any }>('/signing/open', {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token, accessCode },
    });

    const d = res.data;
    // Support both flat backend envelope and wrapped session shape (for unit test mocks)
    if (d.session) {
      return d.session as SigningSession;
    }

    if (d.requiresAccessCode) {
      return {
        participantId: '',
        name: d.partyName || '',
        email: '',
        role: 'SIGNER',
        status: 'SENT',
        signingSequence: 1,
        requiresAccessCode: true,
        partyName: d.partyName,
        agreementTitle: d.agreementTitle,
        document: {
          id: '',
          referenceNumber: '',
          title: d.agreementTitle || '',
          clauses: [],
          parties: [],
        },
        consentText: DEFAULT_CONSENT_TEXT,
        identityNotice: DEFAULT_IDENTITY_NOTICE,
        signatureRecordNotice: DEFAULT_RECORD_NOTICE,
      };
    }

    return {
      participantId: d.participant?.id || '',
      name: d.participant?.name || '',
      email: d.participant?.email || '',
      role: d.participant?.role || 'SIGNER',
      status: d.participant?.status || 'VIEWED',
      agreementStatus: d.status || undefined,
      signingSequence: d.participant?.signingSequence || 1,
      requiresAccessCode: false,
      hasConsented: !!d.participant?.consentedAt || d.participant?.status === 'CONSENTED',
      hasSigned: d.participant?.status === 'SIGNED' || !!d.participant?.signedAt,
      finalizingDocument: !!d.finalizingDocument,
      contentHash: d.contentHash,
      attachments: d.attachments || [],
      document: {
        id: d.agreementId,
        referenceNumber: d.referenceNumber,
        title: d.title,
        effectiveDate: d.effectiveDate,
        expirationDate: d.expirationDate,
        paymentTerms: d.paymentTerms,
        clauses: d.clauses || [],
        parties: d.parties || [],
      },
      consentText: d.consentText || DEFAULT_CONSENT_TEXT,
      identityNotice: d.identityNotice || DEFAULT_IDENTITY_NOTICE,
      signatureRecordNotice: d.signatureRecordNotice || DEFAULT_RECORD_NOTICE,
    };
  },

  async giveConsent(token: string): Promise<{ success: boolean; consentedAt: string }> {
    if (!this.isReal()) {
      return { success: true, consentedAt: new Date().toISOString() };
    }

    const res = await request<{ data: { success: boolean; consentedAt: string } }>('/signing/consent', {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token },
    });

    return res.data;
  },

  async signDocument(
    payload: SignDocumentPayload
  ): Promise<{ success: boolean; status: string; signedAt: string }> {
    if (!this.isReal()) {
      const mockData = loadMock();
      const ag =
        (mockData.agreements || []).find((a: any) => a.token === payload.token || a.id === payload.token) ||
        mockData.agreements?.[0];
      if (ag) {
        if (ag.parties && ag.parties[0]) {
          ag.parties[0].signed = true;
          ag.parties[0].signedAt = new Date().toISOString();
        }
        ag.status = 'Completed';
        persistMock(mockData);
        await appendAudit(ag, 'Document electronically signed');
      }
      return { success: true, status: 'COMPLETED', signedAt: new Date().toISOString() };
    }

    const bodyPayload: Record<string, any> = {
      token: payload.token,
      signatureType: payload.signatureType,
    };
    if (payload.typedName !== undefined) bodyPayload['typedName'] = payload.typedName;
    if (payload.signatureData || payload.signatureImageBase64) {
      bodyPayload['signatureData'] = payload.signatureData || payload.signatureImageBase64;
    }
    if (payload.documentHash) bodyPayload['documentHash'] = payload.documentHash;
    if (payload.fontId) bodyPayload['fontId'] = payload.fontId;

    const res = await request<{ data: { success: boolean; status: string; signedAt: string } }>('/signing/sign', {
      method: 'POST',
      headers: {
        'X-Signing-Token': payload.token,
      },
      body: bodyPayload,
    });

    return res.data;
  },

  async declineDocument(
    token: string,
    reason: string
  ): Promise<{ success: boolean; status: string; declinedAt: string }> {
    if (!this.isReal()) {
      const mockData = loadMock();
      const ag =
        (mockData.agreements || []).find((a: any) => a.token === token || a.id === token) ||
        mockData.agreements?.[0];
      if (ag) {
        ag.status = 'Rejected';
        ag.declineReason = reason;
        persistMock(mockData);
        await appendAudit(ag, `Signing declined: ${reason}`);
      }
      return { success: true, status: 'REJECTED', declinedAt: new Date().toISOString() };
    }

    const res = await request<{ data: { success: boolean; status: string; declinedAt: string } }>('/signing/decline', {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token, reason },
    });

    return res.data;
  },

  async submitReview(
    token: string,
    decision: 'APPROVED' | 'CHANGES_REQUESTED',
    comment?: string
  ): Promise<{ success: boolean; decision: string }> {
    if (!this.isReal()) {
      return { success: true, decision };
    }

    const res = await request<{ data: { success: boolean; decision: string } }>('/signing/review', {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token, decision, comment },
    });

    return res.data;
  },

  async downloadDocument(token: string): Promise<{ downloadUrl: string; expiresIn?: number }> {
    if (!this.isReal()) {
      return { downloadUrl: '#', expiresIn: 300 };
    }

    const res = await request<{ data: { downloadUrl: string; expiresIn?: number } }>('/signing/download', {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token },
    });

    return res.data;
  },

  async downloadAttachment(
    token: string,
    attachmentId: string,
    disposition: 'inline' | 'attachment' = 'attachment'
  ): Promise<{ downloadUrl: string; filename: string; mimeType: string; fileSizeBytes: number; sha256: string }> {
    if (!this.isReal()) {
      return {
        downloadUrl: '#',
        filename: 'attachment.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 0,
        sha256: '',
      };
    }

    const res = await request<{
      data: { downloadUrl: string; filename: string; mimeType: string; fileSizeBytes: number; sha256: string };
    }>(`/signing/attachments/${attachmentId}/download`, {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token, disposition },
    });

    return res.data;
  },
};

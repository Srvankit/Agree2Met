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
  signingSequence: number;
  requiresAccessCode?: boolean;
  hasConsented?: boolean;
  hasSigned?: boolean;
  document: SigningDocumentSnapshot;
  consentDisclosure: string;
}

export interface SignDocumentPayload {
  token: string;
  signatureType: 'DRAWN' | 'TYPED' | 'UPLOADED';
  typedName?: string;
  signatureImageBase64?: string;
  fontId?: string;
}

export const signingService = {
  isReal(): boolean {
    return isServiceReal('signing') || isServiceReal('agreements-signing');
  },

  async openSigning(token: string, accessCode?: string): Promise<SigningSession> {
    if (!this.isReal()) {
      const mockData = loadMock();
      const ag = (mockData.agreements || []).find((a: any) => a.token === token || a.id === token) || mockData.agreements?.[0];
      if (!ag) {
        throw new ApiError('Signing session not found or invalid token', 404, 'NOT_FOUND');
      }

      const party = ag.parties?.[0] || { name: 'Counterparty Signer', email: 'signer@example.com', role: 'Signer' };
      return {
        participantId: party.id || 'mock-participant-1',
        name: party.name,
        email: party.email,
        role: party.role || 'SIGNER',
        status: party.signed ? 'SIGNED' : 'SENT',
        signingSequence: 1,
        requiresAccessCode: false,
        hasConsented: false,
        hasSigned: !!party.signed,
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
        consentDisclosure:
          'By checking this box, I acknowledge that I am agreeing to conduct this transaction electronically pursuant to the Electronic Signatures in Global and National Commerce Act (ESIGN) and the Uniform Electronic Transactions Act (UETA). I agree that my electronic signature constitutes my legal signature and holds the same validity and effect as a handwritten pen-and-ink signature.',
      };
    }

    const res = await request<{ data: { session: SigningSession } }>('/signing/open', {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token, accessCode },
    });

    return res.data.session;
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
      const ag = (mockData.agreements || []).find((a: any) => a.token === payload.token || a.id === payload.token) || mockData.agreements?.[0];
      if (ag) {
        if (ag.parties && ag.parties[0]) {
          ag.parties[0].signed = true;
          ag.parties[0].signedAt = new Date().toISOString();
        }
        ag.status = 'Completed';
        persistMock(mockData);
        appendAudit(ag.id, 'AGREEMENT_SIGNED', 'PARTICIPANT', 'Document electronically signed');
      }
      return { success: true, status: 'COMPLETED', signedAt: new Date().toISOString() };
    }

    const res = await request<{ data: { success: boolean; status: string; signedAt: string } }>('/signing/sign', {
      method: 'POST',
      headers: {
        'X-Signing-Token': payload.token,
      },
      body: payload,
    });

    return res.data;
  },

  async declineDocument(
    token: string,
    reason: string
  ): Promise<{ success: boolean; status: string; declinedAt: string }> {
    if (!this.isReal()) {
      const mockData = loadMock();
      const ag = (mockData.agreements || []).find((a: any) => a.token === token || a.id === token) || mockData.agreements?.[0];
      if (ag) {
        ag.status = 'Rejected';
        ag.declineReason = reason;
        persistMock(mockData);
        appendAudit(ag.id, 'AGREEMENT_DECLINED', 'PARTICIPANT', `Signing declined: ${reason}`);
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

  async downloadDocument(token: string): Promise<{ downloadUrl: string; expiresIn: number }> {
    if (!this.isReal()) {
      return { downloadUrl: '#', expiresIn: 300 };
    }

    const res = await request<{ data: { downloadUrl: string; expiresIn: number } }>('/signing/download', {
      method: 'POST',
      headers: {
        'X-Signing-Token': token,
      },
      body: { token },
    });

    return res.data;
  },
};

/**
 * Agree2Met — PDF Document HTML Template Generator
 *
 * Generates print-ready HTML for agreement PDF rendering via hardened headless Chromium.
 * Follows SYSTEM_ARCHITECTURE.md with safe interpolation, non-completed watermark,
 * page-break constraints, and professional legal formatting.
 */

export interface AgreementPdfTemplateData {
  title: string;
  referenceNumber: string;
  versionNumber: number;
  status: string;
  categoryName?: string;
  contentHash: string;
  effectiveDate?: string | null;
  expirationDate?: string | null;
  parties: Array<{
    name: string;
    companyName?: string | null;
    email: string;
    role: string;
    partyType?: string;
    signingSequence: number;
    status?: string;
    signature?: {
      signatureType: string;
      typedName?: string | null;
      fontId?: string | null;
      imageDataUrl?: string | null;
      imageSha256?: string | null;
      signedAt?: string | Date | null;
      ipAddress?: string | null;
      userAgent?: string | null;
    } | null;
    firstViewedAt?: string | Date | null;
    consentedAt?: string | Date | null;
  }>;
  clauses: Array<{
    sectionNumber: string;
    title: string;
    content: string;
    displayOrder: number;
    isMandatory?: boolean;
  }>;
  paymentTerms?: {
    totalAmount?: number | null;
    currency?: string | null;
    paymentSchedule?: string | null;
    billingNotes?: string | null;
    milestones?: Array<{
      title: string;
      amount: number;
      dueDate?: string;
    }>;
  } | null;
  organizationName?: string;
  auditTrailHeadHash?: string;
  completedAt?: string | Date | null;
}

function escapeHtml(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateAgreementPdfHtml(data: AgreementPdfTemplateData): string {
  const isCompleted = data.status === 'COMPLETED';
  const shortHash = (data.contentHash || '').slice(0, 12);
  const formattedEffective = data.effectiveDate ? new Date(data.effectiveDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'Pending Execution';
  const formattedExpiration = data.expirationDate ? new Date(data.expirationDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'None';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(data.title)} - ${escapeHtml(data.referenceNumber)}</title>
  <style>
    @page {
      size: A4;
      margin: 20mm 15mm 20mm 15mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 10.5pt;
      line-height: 1.6;
      color: #1f2937;
      background: #ffffff;
      padding: 10px 0;
      position: relative;
    }
    ${!isCompleted ? `
    .watermark {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%) rotate(-45deg);
      font-size: 52pt;
      font-weight: 800;
      color: rgba(239, 68, 68, 0.08);
      text-transform: uppercase;
      letter-spacing: 8px;
      z-index: 999;
      pointer-events: none;
      white-space: nowrap;
    }
    ` : ''}
    .header {
      border-bottom: 2px solid #e5e7eb;
      padding-bottom: 16px;
      margin-bottom: 24px;
    }
    .brand-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .brand-name {
      font-size: 14pt;
      font-weight: 700;
      letter-spacing: -0.5px;
      color: #111827;
    }
    .badge {
      display: inline-block;
      font-size: 8pt;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 3px 8px;
      border-radius: 4px;
      background: #f3f4f6;
      color: #4b5563;
      border: 1px solid #d1d5db;
    }
    .badge-completed {
      background: #ecfdf5;
      color: #065f46;
      border-color: #a7f3d0;
    }
    .badge-draft {
      background: #fef2f2;
      color: #991b1b;
      border-color: #fecaca;
    }
    .title {
      font-size: 20pt;
      font-weight: 800;
      line-height: 1.25;
      color: #111827;
      margin-bottom: 8px;
    }
    .metadata-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 12px 16px;
      margin-bottom: 24px;
      font-size: 9pt;
    }
    .meta-item label {
      display: block;
      font-size: 7.5pt;
      font-weight: 600;
      text-transform: uppercase;
      color: #6b7280;
      margin-bottom: 2px;
    }
    .meta-item value {
      display: block;
      font-weight: 600;
      color: #111827;
    }
    .section-title {
      font-size: 12pt;
      font-weight: 700;
      color: #111827;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      border-bottom: 1px solid #e5e7eb;
      padding-bottom: 6px;
      margin-top: 24px;
      margin-bottom: 14px;
      page-break-after: avoid;
    }
    table.parties-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 24px;
      font-size: 9pt;
    }
    table.parties-table th, table.parties-table td {
      border: 1px solid #e5e7eb;
      padding: 8px 10px;
      text-align: left;
    }
    table.parties-table th {
      background: #f9fafb;
      font-weight: 600;
      color: #4b5563;
      text-transform: uppercase;
      font-size: 8pt;
    }
    .clause-block {
      margin-bottom: 18px;
      page-break-inside: avoid;
    }
    .clause-header {
      font-weight: 700;
      font-size: 11pt;
      color: #111827;
      margin-bottom: 4px;
    }
    .clause-content {
      color: #374151;
      text-align: justify;
    }
    .clause-content p {
      margin-bottom: 8px;
    }
    .clause-content ul, .clause-content ol {
      margin-left: 20px;
      margin-bottom: 8px;
    }
    .payment-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 14px;
      margin-bottom: 24px;
      page-break-inside: avoid;
    }
    .payment-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      font-size: 9pt;
    }
    .signature-section {
      margin-top: 36px;
      page-break-inside: avoid;
    }
    .signature-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 32px;
      margin-top: 16px;
    }
    .signature-box {
      border-top: 1px solid #111827;
      padding-top: 8px;
      font-size: 9pt;
    }
    .signature-box .sign-name {
      font-weight: 700;
      color: #111827;
    }
    .signature-box .sign-sub {
      color: #6b7280;
    }
    .certificate-page {
      page-break-before: always;
      padding-top: 10px;
    }
    .cert-header {
      border-bottom: 2px solid #1e3a8a;
      padding-bottom: 10px;
      margin-bottom: 16px;
    }
    .cert-title {
      font-size: 16pt;
      font-weight: 800;
      color: #1e3a8a;
      text-transform: uppercase;
      letter-spacing: 1px;
    }
    .cert-subtitle {
      font-size: 9pt;
      color: #4b5563;
      margin-top: 2px;
    }
    .cert-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
      margin: 14px 0;
    }
    .cert-table th {
      background-color: #f3f4f6;
      border: 1px solid #d1d5db;
      padding: 6px 8px;
      text-align: left;
      font-weight: 600;
      color: #374151;
    }
    .cert-table td {
      border: 1px solid #e5e7eb;
      padding: 6px 8px;
      vertical-align: top;
      color: #1f2937;
    }
    .cert-legal-box {
      background-color: #f9fafb;
      border: 1px solid #e5e7eb;
      border-radius: 6px;
      padding: 10px 12px;
      font-size: 7.5pt;
      color: #4b5563;
      line-height: 1.45;
      margin-top: 16px;
    }
  </style>
</head>
<body>
  ${!isCompleted ? '<div class="watermark">DRAFT — NOT FOR EXECUTION</div>' : ''}

  <div class="header">
    <div class="brand-row">
      <div class="brand-name">AGREE2MET</div>
      <div>
        <span class="badge ${isCompleted ? 'badge-completed' : 'badge-draft'}">
          ${escapeHtml(data.status)}
        </span>
      </div>
    </div>
    <div class="title">${escapeHtml(data.title)}</div>
  </div>

  <div class="metadata-grid">
    <div class="meta-item">
      <label>Reference Number</label>
      <value>${escapeHtml(data.referenceNumber)}</value>
    </div>
    <div class="meta-item">
      <label>Version Snapshot</label>
      <value>v${data.versionNumber}</value>
    </div>
    <div class="meta-item">
      <label>Category</label>
      <value>${escapeHtml(data.categoryName || 'General Contract')}</value>
    </div>
    <div class="meta-item">
      <label>Effective Date</label>
      <value>${escapeHtml(formattedEffective)}</value>
    </div>
    <div class="meta-item">
      <label>Expiration Date</label>
      <value>${escapeHtml(formattedExpiration)}</value>
    </div>
    <div class="meta-item">
      <label>Content Hash</label>
      <value style="font-family: monospace;">${escapeHtml(shortHash)}</value>
    </div>
  </div>

  <div class="section-title">Parties to the Agreement</div>
  <table class="parties-table">
    <thead>
      <tr>
        <th style="width: 8%;">Seq</th>
        <th style="width: 32%;">Name / Signer</th>
        <th style="width: 25%;">Company</th>
        <th style="width: 20%;">Role</th>
        <th style="width: 15%;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${(data.parties || []).map((p) => `
        <tr>
          <td>${p.signingSequence}</td>
          <td>
            <strong>${escapeHtml(p.name)}</strong><br/>
            <span style="color: #6b7280; font-size: 8pt;">${escapeHtml(p.email)}</span>
          </td>
          <td>${escapeHtml(p.companyName || '—')}</td>
          <td>${escapeHtml(p.role)} (${escapeHtml(p.partyType)})</td>
          <td><span class="badge">${escapeHtml(p.status || 'PENDING')}</span></td>
        </tr>
      `).join('')}
    </tbody>
  </table>

  ${data.paymentTerms && data.paymentTerms.totalAmount != null ? `
  <div class="section-title">Financial & Payment Terms</div>
  <div class="payment-box">
    <div class="payment-grid">
      <div class="meta-item">
        <label>Total Value</label>
        <value>${escapeHtml(data.paymentTerms.currency || 'USD')} ${Number(data.paymentTerms.totalAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</value>
      </div>
      <div class="meta-item">
        <label>Schedule</label>
        <value>${escapeHtml(data.paymentTerms.paymentSchedule || 'MILESTONE')}</value>
      </div>
      <div class="meta-item">
        <label>Billing Notes</label>
        <value>${escapeHtml(data.paymentTerms.billingNotes || 'Standard payment terms apply.')}</value>
      </div>
    </div>
    ${(data.paymentTerms.milestones && data.paymentTerms.milestones.length > 0) ? `
      <div style="margin-top: 12px; font-size: 8.5pt;">
        <strong>Milestones:</strong>
        <ul style="margin-left: 18px; margin-top: 4px;">
          ${data.paymentTerms.milestones.map((m) => `
            <li>${escapeHtml(m.title)}: ${escapeHtml(data.paymentTerms?.currency || 'USD')} ${Number(m.amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}${m.dueDate ? ` (Due: ${escapeHtml(m.dueDate)})` : ''}</li>
          `).join('')}
        </ul>
      </div>
    ` : ''}
  </div>
  ` : ''}

  <div class="section-title">Terms & Conditions</div>
  ${(data.clauses || []).map((c) => `
    <div class="clause-block">
      <div class="clause-header">${escapeHtml(c.sectionNumber)} ${escapeHtml(c.title)}</div>
      <div class="clause-content">${c.content}</div>
    </div>
  `).join('')}

  <div class="signature-section">
    <div class="section-title">Signatures</div>
    <div class="signature-grid">
      ${(data.parties || []).filter((p) => p.role === 'SIGNER').map((p) => `
        <div class="signature-box">
          ${p.signature?.imageDataUrl ? `
            <div style="height: 48px; display: flex; align-items: center; margin-bottom: 4px;">
              <img src="${p.signature.imageDataUrl}" style="max-height: 44px; max-width: 170px; object-fit: contain;" alt="Signature" />
            </div>
          ` : (p.signature?.signatureType === 'TYPED' ? `
            <div style="font-family: 'Brush Script MT', cursive, sans-serif; font-size: 18pt; color: #1e3a8a; font-style: italic; margin-bottom: 4px;">
              ${escapeHtml(p.signature.typedName || p.name)}
            </div>
          ` : `
            <div style="height: 44px; display: flex; align-items: flex-end; margin-bottom: 4px; color: #9ca3af; font-size: 8pt;">
              Pending Signature
            </div>
          `)}
          <div class="sign-name">${escapeHtml(p.name)}</div>
          <div class="sign-sub">${escapeHtml(p.companyName ? `${p.companyName} • ` : '')}${escapeHtml(p.email)}</div>
          ${p.signature?.signedAt ? `
            <div style="margin-top: 6px; font-size: 7.5pt; color: #4b5563;">
              Signed: ${new Date(p.signature.signedAt).toUTCString()}<br/>
              IP: ${escapeHtml(p.signature.ipAddress || '127.0.0.1')} • Sig: ${escapeHtml((p.signature.imageSha256 || '').slice(0, 16))}...
            </div>
          ` : `
            <div style="margin-top: 8px; font-size: 8pt; color: #9ca3af;">
              Date: ________________________
            </div>
          `}
        </div>
      `).join('')}
    </div>
  </div>

  ${(isCompleted || data.auditTrailHeadHash) ? `
  <div class="certificate-page">
    <div class="cert-header">
      <div class="cert-title">Certificate of Completion</div>
      <div class="cert-subtitle">Cryptographic Evidence & Execution Summary • Agree2Met Platform</div>
    </div>

    <div class="metadata-grid" style="margin-bottom: 16px;">
      <div class="meta-item">
        <label>Agreement Title</label>
        <value>${escapeHtml(data.title)}</value>
      </div>
      <div class="meta-item">
        <label>Reference Number</label>
        <value>${escapeHtml(data.referenceNumber)}</value>
      </div>
      <div class="meta-item">
        <label>Version Snapshot</label>
        <value>v${data.versionNumber}</value>
      </div>
      <div class="meta-item">
        <label>Execution Status</label>
        <value style="color: #059669; font-weight: 700;">EXECUTED &amp; COMPLETED</value>
      </div>
      <div class="meta-item">
        <label>Completion Date (UTC)</label>
        <value>${data.completedAt ? new Date(data.completedAt).toUTCString() : new Date().toUTCString()}</value>
      </div>
      <div class="meta-item">
        <label>Document Content SHA-256</label>
        <value style="font-family: monospace; font-size: 7pt;">${escapeHtml(data.contentHash)}</value>
      </div>
    </div>

    <div class="section-title">Signer Verification & Audit Log</div>
    <table class="cert-table">
      <thead>
        <tr>
          <th style="width: 25%;">Participant</th>
          <th style="width: 15%;">Role &amp; Sequence</th>
          <th style="width: 22%;">Timestamps (UTC)</th>
          <th style="width: 18%;">Network &amp; Device</th>
          <th style="width: 20%;">Cryptographic Evidence</th>
        </tr>
      </thead>
      <tbody>
        ${(data.parties || []).map((p) => `
          <tr>
            <td>
              <strong>${escapeHtml(p.name)}</strong><br/>
              <span style="color: #4b5563;">${escapeHtml(p.email)}</span><br/>
              <span style="color: #6b7280; font-size: 7.5pt;">${escapeHtml(p.companyName || '—')}</span>
            </td>
            <td>
              <strong>${escapeHtml(p.role)}</strong><br/>
              Sequence: ${p.signingSequence}
            </td>
            <td>
              Viewed: ${p.firstViewedAt ? new Date(p.firstViewedAt).toISOString() : '—'}<br/>
              Consented: ${p.consentedAt ? new Date(p.consentedAt).toISOString() : '—'}<br/>
              Signed: ${p.signature?.signedAt ? new Date(p.signature.signedAt).toISOString() : '—'}
            </td>
            <td>
              IP: ${escapeHtml(p.signature?.ipAddress || '—')}<br/>
              <span style="font-size: 7pt; color: #6b7280;">UA: ${escapeHtml((p.signature?.userAgent || '—').slice(0, 30))}...</span>
            </td>
            <td style="font-family: monospace; font-size: 7pt;">
              Type: ${escapeHtml(p.signature?.signatureType || '—')}<br/>
              Sig Hash: ${escapeHtml((p.signature?.imageSha256 || '—').slice(0, 16))}...
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>

    <div class="cert-legal-box">
      <strong>Audit Trail Head Hash:</strong> <span style="font-family: monospace;">${escapeHtml(data.auditTrailHeadHash || 'Genesis')}</span><br/>
      <div style="margin-top: 6px;">
        <strong>Legal Enforceability Statement:</strong> This document and its accompanying Certificate of Completion constitute an electronic record executed pursuant to the Electronic Signatures in Global and National Commerce Act (ESIGN Act, 15 U.S.C. § 7001 et seq.) and the Uniform Electronic Transactions Act (UETA). The cryptographic audit trail, SHA-256 content hashes, and recorded timestamps provide tamper-evident verification of intent and execution.
      </div>
      <div style="margin-top: 6px; font-weight: 600; color: #b91c1c;">
        Notice: Any manual alteration or tampering with this document invalidates the Certificate of Completion and cryptographic verification.
      </div>
    </div>
  </div>
  ` : ''}
</body>
</html>`;
}

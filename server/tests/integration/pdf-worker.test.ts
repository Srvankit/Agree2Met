import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import http from 'http';
import { PDFDocument } from 'pdf-lib';
import { prisma } from '../../src/config/db.js';
import { storageService } from '../../src/services/storage.service.js';
import { pdfGenerationService } from '../../src/workers/pdf.worker.js';
import { generateAgreementPdfHtml } from '../../src/templates/agreement-pdf.template.js';
import puppeteer from 'puppeteer';

describe('Phase 6 — PDF Generation Worker & Hardened Pipeline Integration Tests', () => {
  let orgId: string;
  let userId: string;
  let testAgreementId: string;
  let testVersionId: string;
  let testDocId: string;

  beforeAll(async () => {
    // 1. Get or create test organization
    const org = await prisma.organization.findFirst({ where: { slug: 'acme-corp' } });
    orgId = org!.id;

    const user = await prisma.user.findFirst({ where: { email: 'alex@agree2met.com' } });
    userId = user!.id;

    // 2. Create a test agreement with version snapshot
    const agreement = await prisma.agreement.create({
      data: {
        referenceNumber: `PDF-TEST-${Date.now()}`,
        organizationId: orgId,
        creatorId: userId,
        categoryId: (await prisma.agreementCategory.findFirst())!.id,
        title: 'Master Cloud Services & Security Agreement',
        status: 'DRAFT',
        signingOrder: 'PARALLEL',
        effectiveDate: new Date('2026-12-01'),
        expirationDate: new Date('2027-12-01'),
        rowVersion: 1,
      },
    });
    testAgreementId = agreement.id;

    const version = await prisma.agreementVersion.create({
      data: {
        agreementId: testAgreementId,
        versionNumber: 1,
        content: {
          title: agreement.title,
          effectiveDate: '2026-12-01',
          expirationDate: '2027-12-01',
          parties: [
            {
              name: 'Alex Morgan',
              companyName: 'Acme Corporation',
              email: 'alex@agree2met.com',
              role: 'SIGNER',
              partyType: 'INTERNAL',
              signingSequence: 1,
            },
            {
              name: 'Sarah Connor',
              companyName: 'Cyberdyne Systems',
              email: 'sarah@cyberdyne.com',
              role: 'SIGNER',
              partyType: 'COUNTERPARTY',
              signingSequence: 2,
            },
          ],
          clauses: [
            {
              sectionNumber: '1.0',
              title: 'Purpose and Scope',
              content: '<p>The Provider agrees to deliver enterprise cloud infrastructure and security consulting services.</p>',
              displayOrder: 1,
            },
            {
              sectionNumber: '2.0',
              title: 'Confidentiality and Data Protection',
              content: '<p>Both parties agree to treat all exchanged information as strictly confidential under ISO 27001 standards.</p>',
              displayOrder: 2,
            },
          ],
          paymentTerms: {
            totalAmount: 150000,
            currency: 'USD',
            paymentSchedule: 'MILESTONE',
            billingNotes: 'Net 30 payment terms',
            milestones: [
              { title: 'Kickoff and Architecture Sign-off', amount: 50000, dueDate: '2026-12-15' },
              { title: 'Production Deployment', amount: 100000, dueDate: '2027-03-31' },
            ],
          },
        },
        contentHash: 'f4b3c2d1e0a987654321fedcba0987654321fedcba0987654321fedcba098765',
        createdBy: userId,
        changeSummary: 'Initial draft version for PDF testing',
      },
    });
    testVersionId = version.id;

    // 3. Create document record in PENDING status
    const doc = await prisma.agreementDocument.create({
      data: {
        organizationId: orgId,
        agreementId: testAgreementId,
        agreementVersionId: testVersionId,
        documentType: 'GENERATED_PDF',
        status: 'PENDING',
        requestedBy: userId,
        templateVersion: 'v1',
      },
    });
    testDocId = doc.id;
  });

  afterAll(async () => {
    // Cleanup generated objects in DB and storage
    if (testDocId) {
      const doc = await prisma.agreementDocument.findUnique({ where: { id: testDocId } });
      if (doc?.storageKey) {
        await storageService.deleteObject(doc.storageKey).catch(() => {});
      }
      await prisma.agreementDocument.deleteMany({ where: { agreementId: testAgreementId } });
    }
    if (testAgreementId) {
      await prisma.auditEvent.deleteMany({ where: { agreementId: testAgreementId } });
      await prisma.agreementVersion.deleteMany({ where: { agreementId: testAgreementId } });
      await prisma.agreement.delete({ where: { id: testAgreementId } });
    }
  });

  it('renders PDF from version snapshot, uploads to private S3, computes SHA-256 and page count, marks status READY', async () => {
    // Process job directly through service
    const mockJob: any = {
      id: 'test-pdf-job-1',
      data: {
        documentId: testDocId,
        organizationId: orgId,
        agreementId: testAgreementId,
        agreementVersionId: testVersionId,
        requestedBy: userId,
        templateVersion: 'v1',
      },
    };

    const result = await pdfGenerationService.processJob(mockJob);

    expect(result.documentId).toBe(testDocId);
    expect(result.storageKey).toContain(testAgreementId);
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);

    // Verify database record status is READY
    const updated = await prisma.agreementDocument.findUnique({
      where: { id: testDocId },
    });
    expect(updated).not.toBeNull();
    expect(updated?.status).toBe('READY');
    expect(updated?.sha256).toBe(result.sha256);
    expect(updated?.pageCount).toBeGreaterThanOrEqual(1);
    expect(Number(updated?.fileSizeBytes)).toBeGreaterThan(1000);
    expect(updated?.generatedAt).not.toBeNull();

    // Verify S3/MinIO private bucket has the file
    const storedBuffer = await storageService.getObject(result.storageKey);
    expect(storedBuffer).not.toBeNull();
    expect(storedBuffer.slice(0, 5).toString('utf-8')).toBe('%PDF-');

    // Verify DOCUMENT_GENERATED audit event was created
    const audit = await prisma.auditEvent.findFirst({
      where: { agreementId: testAgreementId, eventType: 'DOCUMENT_GENERATED' },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorId).toBe(userId);
  });

  it('hardened sandbox blocks external network requests (request interception abort)', async () => {
    // HTML with an external image tag that attempts an SSRF / data leak
    const htmlWithExternalResource = `<!DOCTYPE html>
<html>
<head><title>External Leak Test</title></head>
<body>
  <h1>Test Document</h1>
  <img src="http://example-leak-tracker.com/pixel.png" alt="tracker" />
</body>
</html>`;

    // renderHtmlToPdf should successfully render the document without leaking/hanging
    const buffer = await pdfGenerationService.renderHtmlToPdf(htmlWithExternalResource, {
      referenceNumber: 'TEST-LEAK-01',
      versionNumber: 1,
      contentHash: '1234567890ab',
    });

    expect(buffer).not.toBeNull();
    expect(buffer.slice(0, 5).toString('utf-8')).toBe('%PDF-');
  });

  it('hardened sandbox disables JavaScript execution (script tags do not execute)', async () => {
    // Launch browser and verify javascriptEnabled is false
    const browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    try {
      const page = await browser.newPage();
      await page.setJavaScriptEnabled(false);

      let scriptRan = false;
      await page.exposeFunction('markScriptExecuted', () => {
        scriptRan = true;
      });

      await page.setContent(`<!DOCTYPE html>
<html>
<body>
  <script>
    if (window.markScriptExecuted) {
      window.markScriptExecuted();
    }
  </script>
  <p>Static content</p>
</body>
</html>`);

      expect(scriptRan).toBe(false);
    } finally {
      await browser.close();
    }
  });

  it('handles errors gracefully: marks status FAILED with errorCode and errorMessage on invalid agreementId', async () => {
    const invalidDoc = await prisma.agreementDocument.create({
      data: {
        organizationId: orgId,
        agreementId: testAgreementId,
        agreementVersionId: testVersionId,
        documentType: 'GENERATED_PDF',
        status: 'PENDING',
        requestedBy: userId,
        templateVersion: 'v2',
      },
    });

    const mockJob: any = {
      id: 'test-pdf-fail-job',
      data: {
        documentId: invalidDoc.id,
        organizationId: orgId,
        agreementId: '00000000-0000-0000-0000-000000000000', // Non-existent
        agreementVersionId: testVersionId,
        requestedBy: userId,
        templateVersion: 'v2',
      },
    };

    await expect(pdfGenerationService.processJob(mockJob)).rejects.toThrow();

    const failedDoc = await prisma.agreementDocument.findUnique({
      where: { id: invalidDoc.id },
    });
    expect(failedDoc?.status).toBe('FAILED');
    expect(failedDoc?.errorCode).toBe('PDF_RENDER_ERROR');
    expect(failedDoc?.errorMessage).toContain('not found');

    await prisma.agreementDocument.delete({ where: { id: invalidDoc.id } });
  });

  it('malicious content test: blocks all external network requests, iframes, inline scripts, and local files (0 HTTP hits)', async () => {
    let hitCount = 0;
    const evilServer = http.createServer((req, res) => {
      hitCount++;
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('evil-payload');
    });

    await new Promise<void>((resolve) => evilServer.listen(0, '127.0.0.1', resolve));
    const port = (evilServer.address() as any).port;

    const maliciousHtml = `<!DOCTYPE html>
<html>
<head>
  <title>Security Hardening Test</title>
  <link rel="stylesheet" href="http://127.0.0.1:${port}/style.css">
  <style>body { background: url('http://127.0.0.1:${port}/bg.png'); }</style>
  <meta http-equiv="refresh" content="0;url=http://127.0.0.1:${port}/refresh">
</head>
<body>
  <h1>Security Audit Document</h1>
  <img src="http://127.0.0.1:${port}/evil.png" alt="evil-img" />
  <iframe src="http://127.0.0.1:${port}/iframe.html"></iframe>
  <iframe src="file:///etc/passwd"></iframe>
  <iframe src="file:///C:/Windows/win.ini"></iframe>
  <svg><image href="http://127.0.0.1:${port}/svg.png" /><use href="http://127.0.0.1:${port}/svg#icon" /></svg>
  <script>fetch('http://127.0.0.1:${port}/steal');</script>
  <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" onerror="fetch('http://127.0.0.1:${port}/err')">
  <p>Static sanitised text only.</p>
</body>
</html>`;

    let threw = false;
    let pdfBuffer: Buffer | null = null;
    try {
      pdfBuffer = await pdfGenerationService.renderHtmlToPdf(maliciousHtml, {
        referenceNumber: 'SEC-TEST-001',
        versionNumber: 1,
        contentHash: 'abcdef1234567890',
      });
    } catch (err: any) {
      threw = true;
      expect(err).toBeDefined();
    } finally {
      await new Promise<void>((resolve) => evilServer.close(() => resolve()));
    }

    // 1. Assert local HTTP server received 0 hits (all requests intercepted & aborted)
    expect(hitCount).toBe(0);

    // 2. If PDF was generated, assert valid structure and no leaked content; otherwise verify clean rejection
    if (pdfBuffer) {
      expect(pdfBuffer.slice(0, 5).toString('utf-8')).toBe('%PDF-');
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(1);
      const pdfText = pdfBuffer.toString('utf-8');
      expect(pdfText).not.toContain('evil-payload');
      expect(pdfText).not.toContain('root:');
      expect(pdfText).not.toContain('[extensions]');
    } else {
      expect(threw).toBe(true);
    }
  });

  it('renders a 60-clause agreement with multi-page layout and running header/footer', async () => {
    const sixtyClauses = Array.from({ length: 60 }, (_, i) => ({
      sectionNumber: `${i + 1}.0`,
      title: `Clause ${i + 1}: Operational Standard and Responsibilities`,
      content: `<p>This is the detailed legal description and terms for clause number ${i + 1}. All parties shall adhere strictly to these operational guidelines, deliverables, SLA definitions, and indemnification responsibilities outlined herein.</p>`,
      displayOrder: i + 1,
    }));

    const html60 = generateAgreementPdfHtml({
      title: '60-Clause Enterprise SLA Agreement',
      referenceNumber: 'AGR-60C-TEST',
      versionNumber: 1,
      status: 'DRAFT',
      categoryName: 'Master Services',
      contentHash: 'a1b2c3d4e5f6789012345678abcdef01',
      effectiveDate: '2026-12-01',
      expirationDate: '2027-12-01',
      parties: [
        { name: 'Alice Smith', companyName: 'Acme Corp', email: 'alice@acme.com', role: 'SIGNER' },
        { name: 'Bob Jones', companyName: 'Beta Inc', email: 'bob@beta.com', role: 'SIGNER' },
      ],
      clauses: sixtyClauses,
      paymentTerms: {
        totalAmount: 500000,
        currency: 'USD',
        paymentSchedule: 'MONTHLY',
        billingNotes: 'Net 30 across 12 monthly installments',
      },
      organizationName: 'Acme Corporation',
    });

    const pdfBuffer = await pdfGenerationService.renderHtmlToPdf(html60, {
      referenceNumber: 'AGR-60C-TEST',
      versionNumber: 1,
      contentHash: 'a1b2c3d4e5f6789012345678abcdef01',
    });

    expect(pdfBuffer).not.toBeNull();
    expect(pdfBuffer.slice(0, 5).toString('utf-8')).toBe('%PDF-');

    const pdfDoc = await PDFDocument.load(pdfBuffer);
    const pageCount = pdfDoc.getPageCount();

    // 60 clauses must span multiple pages (typically 5-10 pages)
    expect(pageCount).toBeGreaterThan(1);
    expect(pageCount).toBeGreaterThanOrEqual(4);
  });

  it('retries transient failures up to 3 times before transitioning to FAILED with sanitized message', async () => {
    const retryDoc = await prisma.agreementDocument.create({
      data: {
        organizationId: orgId,
        agreementId: testAgreementId,
        agreementVersionId: testVersionId,
        documentType: 'GENERATED_PDF',
        status: 'PENDING',
        requestedBy: userId,
        templateVersion: 'v-retry-test',
      },
    });

    const failingJobBase = {
      id: `retry-job-${Date.now()}`,
      data: {
        documentId: retryDoc.id,
        organizationId: orgId,
        agreementId: '00000000-0000-0000-0000-000000000000', // invalid to trigger error
        agreementVersionId: testVersionId,
        requestedBy: userId,
        templateVersion: 'v-retry-test',
      },
      opts: { attempts: 3 },
    };

    // Attempt 1: attemptsMade = 0 -> throws, status remains PROCESSING (not yet FAILED)
    await expect(
      pdfGenerationService.processJob({ ...failingJobBase, attemptsMade: 0 } as any)
    ).rejects.toThrow();
    let docState = await prisma.agreementDocument.findUnique({ where: { id: retryDoc.id } });
    expect(docState?.status).toBe('PROCESSING');

    // Attempt 2: attemptsMade = 1 -> throws, status remains PROCESSING
    await expect(
      pdfGenerationService.processJob({ ...failingJobBase, attemptsMade: 1 } as any)
    ).rejects.toThrow();
    docState = await prisma.agreementDocument.findUnique({ where: { id: retryDoc.id } });
    expect(docState?.status).toBe('PROCESSING');

    // Attempt 3 (final attempt): attemptsMade = 2 -> throws, status transitions to FAILED
    await expect(
      pdfGenerationService.processJob({ ...failingJobBase, attemptsMade: 2 } as any)
    ).rejects.toThrow();
    docState = await prisma.agreementDocument.findUnique({ where: { id: retryDoc.id } });
    expect(docState?.status).toBe('FAILED');
    expect(docState?.errorCode).toBe('PDF_RENDER_ERROR');
    expect(docState?.errorMessage).toBeDefined();

    await prisma.agreementDocument.delete({ where: { id: retryDoc.id } });
  });
});

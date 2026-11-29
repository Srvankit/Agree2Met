/**
 * Agree2Met — Hardened Headless Chromium PDF Generation Worker
 *
 * Implements hardened BullMQ worker for 'pdf-generation-queue' according to
 * SYSTEM_ARCHITECTURE.md with Chromium sandbox flags, disabled JavaScript,
 * network interception (aborting external requests), and S3 private storage.
 */

import crypto from 'crypto';
import puppeteer, { Browser } from 'puppeteer';
import { PDFDocument } from 'pdf-lib';
import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { storageService } from '../services/storage.service.js';
import { auditService } from '../services/audit.service.js';
import { PDF_GENERATION_QUEUE } from '../queues/index.js';
import { generateAgreementPdfHtml } from '../templates/agreement-pdf.template.js';
import { logger } from '../utils/logger.js';

export interface PdfGenerationJobData {
  documentId: string;
  organizationId: string;
  agreementId: string;
  agreementVersionId: string;
  requestedBy: string;
  templateVersion?: string;
}

export class PdfGenerationService {
  /**
   * Hardened HTML to PDF rendering using Puppeteer.
   */
  public async renderHtmlToPdf(
    html: string,
    metadata: { referenceNumber: string; versionNumber: number; contentHash: string }
  ): Promise<Buffer> {
    let browser: Browser | null = null;
    try {
      const allowNoSandbox = env.PDF_ALLOW_NO_SANDBOX;
      const isProd = env.NODE_ENV === 'production';

      if (allowNoSandbox && isProd && !env.PDF_ALLOW_NO_SANDBOX_IN_PROD) {
        const errMsg = 'CRITICAL SECURITY VIOLATION: Chromium --no-sandbox is forbidden in production unless PDF_ALLOW_NO_SANDBOX_IN_PROD=true is explicitly set.';
        logger.error(errMsg);
        throw new Error(errMsg);
      }

      const puppeteerArgs = [
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-software-rasterizer',
        '--no-zygote',
      ];

      if (allowNoSandbox) {
        if (isProd) {
          logger.warn('WARNING: Running Chromium with --no-sandbox in production (PDF_ALLOW_NO_SANDBOX_IN_PROD is active).');
        }
        puppeteerArgs.push('--no-sandbox');
      }

      browser = await puppeteer.launch({
        headless: true,
        args: puppeteerArgs,
      });

      const page = await browser.newPage();

      // Security Hardening 1: Disable JavaScript execution in the document
      await page.setJavaScriptEnabled(false);

      // Security Hardening 2: Request interception to block SSRF and external network requests
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const url = req.url();
        // Allow only blank or data URLs
        if (url.startsWith('data:') || url === 'about:blank') {
          req.continue();
        } else {
          logger.warn({ blockedUrl: url }, 'PDF Generator blocked external network request');
          req.abort('blockedbyclient');
        }
      });

      // Security Hardening 3: Timeout enforcement (10s)
      await page.setContent(html, {
        waitUntil: 'load',
        timeout: 10000,
      });

      const footerTemplate = `
        <div style="font-size: 8px; font-family: -apple-system, sans-serif; color: #6b7280; width: 100%; display: flex; justify-content: space-between; padding: 0 15mm;">
          <span>Ref: ${metadata.referenceNumber} | v${metadata.versionNumber} | Hash: ${(metadata.contentHash || '').slice(0, 12)}</span>
          <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
        </div>
      `;

      const pdfUint8Array = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: {
          top: '20mm',
          bottom: '20mm',
          left: '15mm',
          right: '15mm',
        },
        displayHeaderFooter: true,
        headerTemplate: '<div></div>',
        footerTemplate,
      });

      return Buffer.from(pdfUint8Array);
    } finally {
      if (browser) {
        await browser.close().catch((err) => logger.error({ err }, 'Error closing Chromium browser'));
      }
    }
  }

  /**
   * Process a PDF generation job from BullMQ.
   */
  public async processJob(job: Job<PdfGenerationJobData>): Promise<{ documentId: string; storageKey: string; sha256: string }> {
    const { documentId, organizationId, agreementId, agreementVersionId, requestedBy, templateVersion = 'v1' } = job.data;

    logger.info({ jobId: job.id, documentId, agreementId }, 'Starting PDF generation');

    // 1. Mark document status as PROCESSING
    await prisma.agreementDocument.update({
      where: { id: documentId },
      data: { status: 'PROCESSING' },
    });

    try {
      // 2. Fetch Agreement and Snapshot Version
      const [agreement, version] = await Promise.all([
        prisma.agreement.findUnique({
          where: { id: agreementId },
          include: { category: true, organization: true },
        }),
        prisma.agreementVersion.findUnique({
          where: { id: agreementVersionId },
        }),
      ]);

      if (!agreement || !version) {
        throw new Error(`Agreement (${agreementId}) or Version (${agreementVersionId}) not found.`);
      }

      const content = version.content as any;

      // 3. Generate HTML
      const html = generateAgreementPdfHtml({
        title: content.title || agreement.title,
        referenceNumber: agreement.referenceNumber,
        versionNumber: version.versionNumber,
        status: agreement.status,
        categoryName: agreement.category?.name,
        contentHash: version.contentHash,
        effectiveDate: content.effectiveDate || (agreement.effectiveDate ? agreement.effectiveDate.toISOString() : null),
        expirationDate: content.expirationDate || (agreement.expirationDate ? agreement.expirationDate.toISOString() : null),
        parties: content.parties || [],
        clauses: content.clauses || [],
        paymentTerms: content.paymentTerms || null,
        organizationName: agreement.organization?.name,
      });

      // 4. Render PDF with hardened Chromium
      const pdfBuffer = await this.renderHtmlToPdf(html, {
        referenceNumber: agreement.referenceNumber,
        versionNumber: version.versionNumber,
        contentHash: version.contentHash,
      });

      // 5. Calculate Page Count and SHA-256
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      const pageCount = pdfDoc.getPageCount();
      const sha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
      const fileSizeBytes = BigInt(pdfBuffer.length);

      // 6. Upload to MinIO/S3 private bucket
      const storageKey = `documents/${organizationId}/${agreementId}/v${version.versionNumber}-pdf-${templateVersion}.pdf`;
      await storageService.putObject(storageKey, pdfBuffer, 'application/pdf');

      // 7. Update AgreementDocument record to READY
      const updatedDoc = await prisma.agreementDocument.update({
        where: { id: documentId },
        data: {
          status: 'READY',
          storageKey,
          fileSizeBytes,
          sha256,
          pageCount,
          templateVersion,
          generatedAt: new Date(),
          errorCode: null,
          errorMessage: null,
        },
      });

      // 8. Cryptographic Audit Trail Event
      await auditService.createEvent({
        agreementId,
        eventType: 'DOCUMENT_GENERATED',
        actorType: 'SYSTEM',
        actorId: requestedBy,
        actorName: 'PDF Generation Engine',
        actorEmail: 'system@agree2met.internal',
        payload: {
          documentId,
          agreementVersionId,
          versionNumber: version.versionNumber,
          documentType: updatedDoc.documentType,
          templateVersion,
          sha256,
          pageCount,
          fileSizeBytes: Number(fileSizeBytes),
          storageKey,
        },
      });

      logger.info({ documentId, storageKey, pageCount, sha256 }, 'PDF generation completed successfully');

      return { documentId, storageKey, sha256 };
    } catch (error: any) {
      logger.error({ error, documentId, agreementId, attemptsMade: job.attemptsMade }, 'PDF generation attempt failed');

      const maxAttempts = job.opts?.attempts ?? 1;
      const attemptsMade = job.attemptsMade ?? 0;
      const isFinalAttempt = (attemptsMade + 1) >= maxAttempts;

      if (isFinalAttempt) {
        const sanitizedMsg = error?.message?.includes('not found')
          ? error.message
          : 'PDF generation failed after multiple attempts.';

        await prisma.agreementDocument.update({
          where: { id: documentId },
          data: {
            status: 'FAILED',
            errorCode: 'PDF_RENDER_ERROR',
            errorMessage: sanitizedMsg,
          },
        });
      }

      throw error;
    }
  }
}

export const pdfGenerationService = new PdfGenerationService();

export function createPdfWorker(): Worker<PdfGenerationJobData> {
  const worker = new Worker<PdfGenerationJobData>(
    PDF_GENERATION_QUEUE,
    async (job: Job<PdfGenerationJobData>) => {
      return pdfGenerationService.processJob(job);
    },
    {
      connection: redis,
      concurrency: 2, // Concurrency limit 2 to prevent memory spikes
    }
  );

  worker.on('completed', (job: Job<PdfGenerationJobData>) => {
    logger.info({ jobId: job.id, documentId: job.data.documentId }, 'PDF job completed');
  });

  worker.on('failed', (job: Job<PdfGenerationJobData> | undefined, error: Error) => {
    logger.error({ jobId: job?.id, documentId: job?.data.documentId, error }, 'PDF job failed');
  });

  return worker;
}

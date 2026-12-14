/**
 * Agree2Met — Hardened Headless Chromium PDF Generation Worker
 *
 * Implements hardened BullMQ worker for 'pdf-generation-queue' according to
 * SYSTEM_ARCHITECTURE.md with Chromium sandbox flags, disabled JavaScript,
 * network interception (aborting external requests), and S3 private storage.
 */

import crypto from 'crypto';
import puppeteer, { Browser, BrowserContext, Page } from 'puppeteer';
import { PDFDocument } from 'pdf-lib';
import { Worker, Job } from 'bullmq';
import { redis } from '../config/redis.js';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';
import { storageService } from '../services/storage.service.js';
import { auditService } from '../services/audit.service.js';
import { notificationService } from '../services/notification.service.js';
import { PDF_GENERATION_QUEUE, getBullmqPrefixOption, enqueuePdfGeneration } from '../queues/index.js';
import { generateAgreementPdfHtml } from '../templates/agreement-pdf.template.js';
import { logger } from '../utils/logger.js';
import { escapeHtml } from '../utils/html.js';
import { runWithRequestId } from '../utils/request-context.js';

export interface PdfGenerationJobData {
  documentId: string;
  organizationId: string;
  agreementId: string;
  agreementVersionId: string;
  requestedBy: string;
  templateVersion?: string;
  requestId?: string;
}

export class PdfGenerationService {
  private activeBrowser: Browser | null = null;
  private browserLaunchPromise: Promise<Browser> | null = null;
  private activeRenders = 0;
  private idleCloseTimer: NodeJS.Timeout | null = null;

  private clearIdleCloseTimer() {
    if (this.idleCloseTimer) {
      clearTimeout(this.idleCloseTimer);
      this.idleCloseTimer = null;
    }
  }

  private scheduleIdleClose() {
    this.clearIdleCloseTimer();
    this.idleCloseTimer = setTimeout(() => {
      if (this.activeRenders === 0) {
        void this.closeBrowser();
      }
    }, 15_000);
    this.idleCloseTimer.unref();
  }

  private async getSharedBrowser(puppeteerArgs: string[]): Promise<Browser> {
    this.clearIdleCloseTimer();
    if (this.activeBrowser && this.activeBrowser.connected) {
      return this.activeBrowser;
    }
    if (this.browserLaunchPromise) {
      return this.browserLaunchPromise;
    }

    const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || undefined;
    const headlessMode = executablePath?.includes('headless-shell') ? 'shell' : true;
    const launchPromise = puppeteer
      .launch({
        headless: headlessMode,
        ...(executablePath ? { executablePath } : {}),
        args: puppeteerArgs,
      })
      .then((browser) => {
        this.activeBrowser = browser;
        browser.once('disconnected', () => {
          if (this.activeBrowser === browser) {
            this.activeBrowser = null;
          }
        });
        return browser;
      })
      .finally(() => {
        if (this.browserLaunchPromise === launchPromise) {
          this.browserLaunchPromise = null;
        }
      });

    this.browserLaunchPromise = launchPromise;
    return launchPromise;
  }

  public async closeBrowser(): Promise<void> {
    this.clearIdleCloseTimer();
    const browser = this.activeBrowser;
    this.activeBrowser = null;
    if (browser) {
      await browser.close().catch((err) => logger.error({ err }, 'Error closing shared Chromium browser'));
    }
  }

  /**
   * Hardened HTML to PDF rendering using Puppeteer with isolated per-job browser contexts
   * over a shared reusable Chromium process (auto-restarted if disconnected/crashed).
   */
  public async renderHtmlToPdf(
    html: string,
    metadata: { referenceNumber: string; versionNumber: number; contentHash: string }
  ): Promise<Buffer> {
    let browser: Browser | null = null;
    let context: BrowserContext | null = null;
    let page: Page | null = null;
    this.activeRenders += 1;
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
      ];

      if (allowNoSandbox) {
        if (isProd) {
          logger.warn('WARNING: Running Chromium with --no-sandbox in production (PDF_ALLOW_NO_SANDBOX_IN_PROD is active).');
        }
        puppeteerArgs.push('--no-sandbox', '--no-zygote');
      }

      browser = await this.getSharedBrowser(puppeteerArgs);
      context = await browser.createBrowserContext();
      page = await context.newPage();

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
    } catch (err) {
      // If Chromium crashed or disconnected mid-render, drop the handle so the next job launches a fresh browser.
      const msg = err instanceof Error ? err.message : String(err);
      if (
        browser &&
        (!browser.connected ||
          /Target closed|Session closed|Protocol error|Connection closed|Browser closed|disconnected|EPIPE|ECONNRESET/i.test(
            msg,
          ))
      ) {
        if (this.activeBrowser === browser) {
          this.activeBrowser = null;
        }
        await browser.close().catch(() => {});
      }
      throw err;
    } finally {
      if (page) {
        await page.close().catch(() => {});
      }
      if (context) {
        await context.close().catch((err) => logger.error({ err }, 'Error closing Chromium browser context'));
      }
      this.activeRenders = Math.max(0, this.activeRenders - 1);
      if (this.activeRenders === 0) {
        this.scheduleIdleClose();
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
      // 2. Fetch Agreement, Snapshot Version, and Document Record
      const [agreement, version, docRecord] = await Promise.all([
        prisma.agreement.findUnique({
          where: { id: agreementId },
          include: { category: true, organization: true },
        }),
        prisma.agreementVersion.findUnique({
          where: { id: agreementVersionId },
        }),
        prisma.agreementDocument.findUnique({
          where: { id: documentId },
        }),
      ]);

      if (!agreement || !version) {
        throw new Error(`Agreement (${agreementId}) or Version (${agreementVersionId}) not found.`);
      }

      const content = version.content as any;
      const isExecutedPdf = docRecord?.documentType === 'EXECUTED_PDF' || agreement.status === 'COMPLETED';

      // 3. Resolve Signatures and Evidence if Executed PDF
      let partiesWithSignatures = content.parties || [];
      let auditTrailHeadHash: string | undefined = undefined;

      if (isExecutedPdf) {
        const [signatures, signatureRequests, lastAuditEvent] = await Promise.all([
          prisma.signature.findMany({ where: { agreementId } }),
          prisma.signatureRequest.findMany({
            where: { agreementId },
            include: { party: { select: { email: true } } },
          }),
          prisma.auditEvent.findFirst({ where: { agreementId }, orderBy: { seq: 'desc' } }),
        ]);

        auditTrailHeadHash = lastAuditEvent?.eventHash || '0'.repeat(64);

        partiesWithSignatures = await Promise.all(
          (content.parties || []).map(async (p: any) => {
            const sigReq = signatureRequests.find(
              (r) =>
                (p.id && r.agreementPartyId === p.id) ||
                (p.email && r.party?.email?.toLowerCase() === String(p.email).toLowerCase())
            );
            const sig = signatures.find((s) => s.signatureRequestId === sigReq?.id);

            let imageDataUrl: string | null = null;
            if (sig?.storageKey && sig.signatureType !== 'TYPED') {
              try {
                const imgBuf = await storageService.getObject(sig.storageKey);
                imageDataUrl = `data:image/png;base64,${imgBuf.toString('base64')}`;
              } catch (e) {
                logger.warn({ err: e, key: sig.storageKey }, 'Could not read signature image from storage');
              }
            }

            return {
              ...p,
              firstViewedAt: sigReq?.firstViewedAt,
              consentedAt: sigReq?.consentedAt,
              signature: sig
                ? {
                    signatureType: sig.signatureType,
                    typedName: sig.typedName,
                    fontId: sig.fontId,
                    imageDataUrl,
                    imageSha256: sig.imageSha256,
                    signedAt: sig.signedAt,
                    ipAddress: sig.ipAddress,
                    userAgent: sig.userAgent,
                  }
                : null,
            };
          })
        );
      }

      // 4. Generate HTML
      const html = generateAgreementPdfHtml({
        title: content.title || agreement.title,
        referenceNumber: agreement.referenceNumber,
        versionNumber: version.versionNumber,
        status: isExecutedPdf ? 'COMPLETED' : agreement.status,
        categoryName: agreement.category?.name,
        contentHash: version.contentHash,
        effectiveDate: content.effectiveDate || (agreement.effectiveDate ? agreement.effectiveDate.toISOString() : null),
        expirationDate: content.expirationDate || (agreement.expirationDate ? agreement.expirationDate.toISOString() : null),
        parties: partiesWithSignatures,
        clauses: content.clauses || [],
        paymentTerms: content.paymentTerms || null,
        organizationName: agreement.organization?.name,
        auditTrailHeadHash,
        completedAt: agreement.completedAt,
      });

      // 5. Render PDF with hardened Chromium
      const pdfBuffer = await this.renderHtmlToPdf(html, {
        referenceNumber: agreement.referenceNumber,
        versionNumber: version.versionNumber,
        contentHash: version.contentHash,
      });

      // 6. Calculate Page Count and SHA-256
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      const pageCount = pdfDoc.getPageCount();
      const sha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');
      const fileSizeBytes = BigInt(pdfBuffer.length);

      // 7. Upload to MinIO/S3 private bucket
      const docTypeSlug = isExecutedPdf ? 'executed' : 'pdf';
      const storageKey = `documents/${organizationId}/${agreementId}/v${version.versionNumber}-${docTypeSlug}-${templateVersion}.pdf`;
      await storageService.putObject(storageKey, pdfBuffer, 'application/pdf');

      // 8. Update AgreementDocument record to READY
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

      // 9. Cryptographic Audit Trail Event
      await auditService.createEvent({
        agreementId,
        eventType: isExecutedPdf ? 'DOCUMENT_GENERATED' : 'DOCUMENT_GENERATED',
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

      // 10. Completion notice emails (idempotent per party + creator) + in-app notification
      if (isExecutedPdf) {
        const clientUrl = env.CLIENT_URL || 'http://localhost:5173';
        const docUrl = `${clientUrl}/app/agreements/${agreementId}`;
        const safeTitle = escapeHtml(agreement.title);
        const notifiedEmails = new Set<string>();

        await notificationService
          .emit({
            kind: 'INTERNAL',
            organizationId,
            userId: agreement.creatorId,
            agreementId,
            eventType: 'EXECUTED_PDF_READY',
            title: `Executed document ready: ${agreement.title}`,
            body: `Final executed PDF and Certificate of Completion (${pageCount} pages) are ready for download.`,
            linkPath: `/app/agreements/${agreementId}`,
            dedupeKey: `exec-pdf-ready:${agreementId}:${documentId}`,
            metadata: { documentId, pageCount },
          })
          .catch((err) => logger.error({ err, documentId }, 'Failed to emit EXECUTED_PDF_READY notification'));

        const recipients: Array<{ email: string; name: string }> = [
          ...((content.parties || [])
            .filter((r: any) => !!r.email)
            .map((r: any) => ({ email: String(r.email).toLowerCase(), name: r.name || r.email }))),
        ];

        const creatorUser = await prisma.user.findUnique({
          where: { id: agreement.creatorId },
          include: { profile: true },
        });
        if (creatorUser?.email) {
          recipients.push({
            email: creatorUser.email.toLowerCase(),
            name: creatorUser.profile?.displayName || creatorUser.email,
          });
        }

        for (const recipient of recipients) {
          if (notifiedEmails.has(recipient.email)) continue;
          notifiedEmails.add(recipient.email);

          await notificationService
            .emit({
              kind: 'EXTERNAL_EMAIL',
              organizationId,
              agreementId,
              eventType: 'AGREEMENT_COMPLETED',
              recipientEmail: recipient.email,
              recipientName: recipient.name,
              subject: `Completed: ${agreement.title} is now executed`,
              html: `
                <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                  <h2 style="color: #059669;">Agreement Completed</h2>
                  <p>Hello ${escapeHtml(recipient.name)},</p>
                  <p>All required parties have signed <strong>${safeTitle}</strong>.</p>
                  <p>The executed PDF with Certificate of Completion has been generated and is ready for download.</p>
                  <p><a href="${escapeHtml(docUrl)}" style="background-color: #059669; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">View Executed Agreement</a></p>
                </div>
              `,
              text: `Hello ${recipient.name},\n\nAll required parties have signed "${agreement.title}".\n\nView here: ${docUrl}`,
              deliveryKey: `exec-pdf-complete:${agreementId}:${documentId}:${recipient.email}`,
            })
            .catch((err) => logger.error({ err, email: recipient.email }, 'Failed to emit completion email delivery'));
        }
      }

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

        const agreementExists = await prisma.agreement.count({ where: { id: agreementId } });
        if (agreementExists > 0) {
          await auditService.createEvent({
            agreementId,
            eventType: 'DOCUMENT_GENERATION_FAILED',
            actorType: 'SYSTEM',
            actorId: requestedBy,
            actorName: 'PDF Generation Engine',
            actorEmail: 'system@agree2met.internal',
            payload: {
              documentId,
              agreementVersionId,
              errorCode: 'PDF_RENDER_ERROR',
              errorMessage: sanitizedMsg,
              attemptsMade: attemptsMade + 1,
            },
          }).catch((auditErr) => logger.error({ auditErr, documentId }, 'Failed to record DOCUMENT_GENERATION_FAILED audit event'));

          await notificationService
            .emit({
              kind: 'INTERNAL',
              organizationId,
              userId: requestedBy,
              agreementId,
              eventType: 'DOCUMENT_GENERATION_FAILED',
              title: 'Document generation failed',
              body: sanitizedMsg,
              linkPath: `/app/agreements/${agreementId}`,
              dedupeKey: `pdf-failed:${agreementId}:${documentId}`,
              metadata: { documentId },
            })
            .catch((notifErr) => logger.error({ notifErr, documentId }, 'Failed to emit DOCUMENT_GENERATION_FAILED notification'));
        }
      }

      throw error;
    }
  }

  /**
   * Recovers COMPLETED agreements whose EXECUTED_PDF failed or was not yet queued.
   */
  public async recoverMissingExecutedPdfs(): Promise<{ recoveredCount: number }> {
    const staleCutoff = new Date(Date.now() - 60_000);
    const failedDocs = await prisma.agreementDocument.findMany({
      where: {
        documentType: 'EXECUTED_PDF',
        agreement: { status: 'COMPLETED', deletedAt: null },
        OR: [{ status: 'FAILED' }, { status: 'PENDING', createdAt: { lte: staleCutoff } }],
      },
      take: 25,
    });

    let recoveredCount = 0;
    for (const doc of failedDocs) {
      await prisma.agreementDocument.update({
        where: { id: doc.id },
        data: { status: 'PENDING', errorCode: null, errorMessage: null },
      });

      await enqueuePdfGeneration(
        'generate-executed-pdf',
        {
          documentId: doc.id,
          organizationId: doc.organizationId,
          agreementId: doc.agreementId,
          agreementVersionId: doc.agreementVersionId,
          requestedBy: doc.requestedBy,
          templateVersion: doc.templateVersion,
        },
        {
          jobId: `pdf-exec-recover-${doc.id}-${Date.now()}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
        }
      );
      recoveredCount++;
    }

    return { recoveredCount };
  }
}

export const pdfGenerationService = new PdfGenerationService();

export function createPdfWorker(): Worker<PdfGenerationJobData> {
  const worker = new Worker<PdfGenerationJobData>(
    PDF_GENERATION_QUEUE,
    async (job: Job<PdfGenerationJobData>) =>
      runWithRequestId(job.data.requestId, async () => pdfGenerationService.processJob(job)),
      {
        connection: redis,
        ...getBullmqPrefixOption(),
        concurrency: 3, // Bounded concurrency reusing shared Chromium process
        lockDuration: 30000,
        stalledInterval: 15000,
      }
  );

  worker.on('completed', (job: Job<PdfGenerationJobData>) => {
    logger.info({ jobId: job.id, documentId: job.data.documentId, requestId: job.data?.requestId }, 'PDF job completed');
  });

  worker.on('failed', (job: Job<PdfGenerationJobData> | undefined, error: Error) => {
    logger.error({ jobId: job?.id, documentId: job?.data.documentId, requestId: job?.data?.requestId, error }, 'PDF job failed');
  });

  worker.on('closed', () => {
    void pdfGenerationService.closeBrowser();
  });

  const originalClose = worker.close.bind(worker);
  worker.close = async (force?: boolean) => {
    await originalClose(force);
    await pdfGenerationService.closeBrowser();
  };

  return worker;
}

import crypto from 'node:crypto';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { prisma } from '../config/db.js';
import { storageService } from './storage.service.js';
import { logger, sanitizeErrorForLog } from '../utils/logger.js';

const MAX_CONCURRENT_PDF_LITE = 2;
let activePdfLiteJobs = 0;
const waitQueue: Array<() => void> = [];

async function runWithPdfLiteLimit<T>(fn: () => Promise<T>): Promise<T> {
  if (activePdfLiteJobs >= MAX_CONCURRENT_PDF_LITE) {
    await new Promise<void>((resolve) => waitQueue.push(resolve));
  }
  activePdfLiteJobs += 1;
  try {
    return await fn();
  } finally {
    activePdfLiteJobs -= 1;
    const next = waitQueue.shift();
    if (next) next();
  }
}

/**
 * Converts arbitrary UTF-8 strings to WinAnsi-safe text for pdf-lib StandardFonts
 * so smart quotes, em-dashes, non-breaking spaces, and emoji never throw.
 */
function safePdfText(input: unknown): string {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\n]/g, '?');
}

function wrapTextLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const normalized = safePdfText(text);
  const paragraphs = normalized.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Handle extremely long unbroken tokens
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toISOString().slice(0, 10);
}

/**
 * Pure-Node pdf-lib renderer for low-memory hosts (e.g., Render Free 512 MB).
 * Produces real multi-page Draft PDFs, Executed PDFs with embedded signature metadata/images,
 * and a Certificate of Completion page WITHOUT launching Chromium.
 */
export class PdfLiteService {
  public async renderDocument(params: {
    documentId: string;
    organizationId: string;
    agreementId: string;
    agreementVersionId: string;
    requestedBy: string;
    documentType?: string;
    templateVersion?: string;
  }): Promise<{
    documentId: string;
    status: string;
    storageKey: string | null;
    sha256: string | null;
    pageCount: number | null;
  }> {
    return runWithPdfLiteLimit(async () => {
      const docRow = await prisma.agreementDocument.findUnique({
        where: { id: params.documentId },
      });
      if (!docRow || docRow.organizationId !== params.organizationId) {
        throw new Error('AgreementDocument not found.');
      }

      const isExecuted = docRow.documentType === 'EXECUTED_PDF';
      await prisma.agreementDocument.update({
        where: { id: docRow.id },
        data: { status: 'PROCESSING', errorCode: null, errorMessage: null },
      });

      try {
        const version = await prisma.agreementVersion.findUnique({
          where: { id: docRow.agreementVersionId },
          include: {
            agreement: {
              include: {
                organization: { select: { name: true } },
              },
            },
          },
        });
        if (!version) {
          throw new Error('Agreement version snapshot not found.');
        }

        const agreement = version.agreement;
        const snapshot = (version.content as Record<string, any>) || {};
        const clauses = Array.isArray(snapshot.clauses) ? snapshot.clauses : [];
        const parties = Array.isArray(snapshot.parties) ? snapshot.parties : [];
        const payment = snapshot.payment && typeof snapshot.payment === 'object' ? snapshot.payment : null;

        const signatures = isExecuted
          ? await prisma.signature.findMany({
              where: { agreementId: agreement.id },
              include: {
                signatureRequest: {
                  include: {
                    party: { select: { name: true, email: true, role: true } },
                  },
                },
              },
              orderBy: { signedAt: 'asc' },
            })
          : [];

        const auditEvents = isExecuted
          ? await prisma.auditEvent.findMany({
              where: { agreementId: agreement.id },
              orderBy: { seq: 'asc' },
              take: 50,
            })
          : [];

        const pdfDoc = await PDFDocument.create();
        pdfDoc.setTitle(safePdfText(`${agreement.referenceNumber} - ${agreement.title}`));
        pdfDoc.setAuthor('Agree2Met');
        pdfDoc.setSubject(isExecuted ? 'Executed Agreement & Certificate' : 'Agreement Document');
        pdfDoc.setCreator('Agree2Met pdf-lib engine');

        const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

        const navy = rgb(0x13 / 255, 0x2a / 255, 0x49 / 255);
        const teal = rgb(0x13 / 255, 0xb8 / 255, 0xa4 / 255);
        const ink = rgb(0x1e / 255, 0x29 / 255, 0x3b / 255);
        const muted = rgb(0x50 / 255, 0x62 / 255, 0x7a / 255);
        const border = rgb(0xd5 / 255, 0xdf / 255, 0xea / 255);
        const paper = rgb(0xf4 / 255, 0xf8 / 255, 0xfb / 255);

        const pageW = 595.28; // A4
        const pageH = 841.89;
        const marginX = 48;
        const contentW = pageW - marginX * 2;
        const bottomMargin = 60;

        let page: PDFPage = pdfDoc.addPage([pageW, pageH]);
        let y = pageH - 52;

        const addPage = () => {
          page = pdfDoc.addPage([pageW, pageH]);
          y = pageH - 52;
        };

        const ensureSpace = (needed: number) => {
          if (y - needed < bottomMargin) {
            addPage();
          }
        };

        // Top Navy Header Band
        page.drawRectangle({ x: 0, y: pageH - 86, width: pageW, height: 86, color: navy });
        page.drawRectangle({ x: 0, y: pageH - 90, width: pageW, height: 4, color: teal });

        page.drawText('AGREE2MET', {
          x: marginX,
          y: pageH - 36,
          size: 11,
          font: fontBold,
          color: teal,
        });
        page.drawText(
          safePdfText(isExecuted ? 'EXECUTED AGREEMENT' : 'AGREEMENT DOCUMENT'),
          {
            x: pageW - marginX - 160,
            y: pageH - 36,
            size: 10,
            font: fontBold,
            color: rgb(1, 1, 1),
          },
        );
        page.drawText(safePdfText(agreement.title).slice(0, 80), {
          x: marginX,
          y: pageH - 64,
          size: 17,
          font: fontBold,
          color: rgb(1, 1, 1),
        });

        y = pageH - 116;

        // Metadata Grid Box
        page.drawRectangle({
          x: marginX,
          y: y - 58,
          width: contentW,
          height: 62,
          color: paper,
          borderColor: border,
          borderWidth: 1,
        });
        const metaCols: Array<[string, string]> = [
          ['REFERENCE', safePdfText(agreement.referenceNumber)],
          ['VERSION', `v${version.versionNumber}`],
          ['STATUS', safePdfText(agreement.status)],
          ['EFFECTIVE DATE', formatDate(snapshot.effectiveDate || agreement.effectiveDate)],
        ];
        metaCols.forEach(([label, val], idx) => {
          const cx = marginX + 12 + idx * (contentW / 4);
          page.drawText(label, { x: cx, y: y - 16, size: 7.5, font: fontBold, color: muted });
          page.drawText(safePdfText(val).slice(0, 22), {
            x: cx,
            y: y - 34,
            size: 10,
            font: fontBold,
            color: navy,
          });
        });
        page.drawText(
          safePdfText(
            `Workspace: ${agreement.organization?.name || 'Organization'}   |   Snapshot SHA-256: ${version.contentHash.slice(0, 32)}...`,
          ),
          { x: marginX + 12, y: y - 50, size: 7.5, font: fontMono, color: muted },
        );
        y -= 82;

        // Parties
        if (parties.length > 0) {
          ensureSpace(60);
          page.drawText('PARTIES', { x: marginX, y, size: 10, font: fontBold, color: navy });
          y -= 6;
          page.drawLine({
            start: { x: marginX, y },
            end: { x: pageW - marginX, y },
            thickness: 1,
            color: border,
          });
          y -= 16;

          for (const party of parties) {
            ensureSpace(28);
            const name = safePdfText(party.name || party.companyName || 'Party');
            const role = safePdfText(party.role || 'PARTICIPANT');
            const email = safePdfText(party.email || '');
            page.drawText(`${name} (${role})`, {
              x: marginX,
              y,
              size: 10,
              font: fontBold,
              color: ink,
            });
            if (email) {
              page.drawText(email, { x: marginX + 240, y, size: 9, font: fontRegular, color: muted });
            }
            y -= 18;
          }
          y -= 10;
        }

        // Clauses
        ensureSpace(40);
        page.drawText('AGREEMENT TERMS & CLAUSES', {
          x: marginX,
          y,
          size: 10,
          font: fontBold,
          color: navy,
        });
        y -= 6;
        page.drawLine({
          start: { x: marginX, y },
          end: { x: pageW - marginX, y },
          thickness: 1,
          color: border,
        });
        y -= 18;

        if (clauses.length === 0) {
          page.drawText('No structured clauses recorded in this version snapshot.', {
            x: marginX,
            y,
            size: 10,
            font: fontRegular,
            color: muted,
          });
          y -= 20;
        } else {
          for (const [i, c] of clauses.entries()) {
            const heading = `${i + 1}. ${safePdfText(c.title || c.heading || 'Clause')}`;
            ensureSpace(34);
            page.drawText(heading.slice(0, 95), {
              x: marginX,
              y,
              size: 11,
              font: fontBold,
              color: navy,
            });
            y -= 16;

            const bodyText = safePdfText(c.body || c.content || '');
            const wrapped = wrapTextLines(bodyText, fontRegular, 9.5, contentW);
            for (const line of wrapped) {
              ensureSpace(14);
              if (line) {
                page.drawText(line, {
                  x: marginX,
                  y,
                  size: 9.5,
                  font: fontRegular,
                  color: ink,
                });
              }
              y -= 13;
            }
            y -= 10;
          }
        }

        // Payment Summary (if present)
        if (payment && (payment.amount || payment.totalAmount || Array.isArray(payment.milestones))) {
          ensureSpace(60);
          page.drawText('PAYMENT TERMS', { x: marginX, y, size: 10, font: fontBold, color: navy });
          y -= 6;
          page.drawLine({
            start: { x: marginX, y },
            end: { x: pageW - marginX, y },
            thickness: 1,
            color: border,
          });
          y -= 16;
          const currency = safePdfText(payment.currency || 'USD');
          const total = payment.totalAmount ?? payment.amount;
          if (total !== undefined && total !== null && total !== '') {
            page.drawText(`Total Value: ${currency} ${safePdfText(total)}`, {
              x: marginX,
              y,
              size: 10,
              font: fontBold,
              color: ink,
            });
            y -= 16;
          }
          if (Array.isArray(payment.milestones)) {
            for (const ms of payment.milestones) {
              ensureSpace(16);
              page.drawText(
                safePdfText(
                  `- ${ms.label || ms.title || 'Milestone'}: ${currency} ${ms.amount ?? '—'} (Due: ${formatDate(ms.dueDate)})`,
                ).slice(0, 100),
                { x: marginX + 8, y, size: 9, font: fontRegular, color: ink },
              );
              y -= 14;
            }
          }
          y -= 10;
        }

        // Certificate of Completion Page (for EXECUTED_PDF)
        if (isExecuted) {
          addPage();
          page.drawRectangle({ x: 0, y: pageH - 64, width: pageW, height: 64, color: navy });
          page.drawRectangle({ x: 0, y: pageH - 68, width: pageW, height: 4, color: teal });
          page.drawText('CERTIFICATE OF COMPLETION', {
            x: marginX,
            y: pageH - 40,
            size: 15,
            font: fontBold,
            color: rgb(1, 1, 1),
          });
          y = pageH - 96;

          page.drawText(safePdfText(`Agreement: ${agreement.title} (${agreement.referenceNumber})`), {
            x: marginX,
            y,
            size: 10,
            font: fontBold,
            color: navy,
          });
          y -= 16;
          page.drawText(safePdfText(`Frozen Snapshot Hash (SHA-256): ${version.contentHash}`), {
            x: marginX,
            y,
            size: 8,
            font: fontMono,
            color: muted,
          });
          y -= 24;

          page.drawText('RECORDED SIGNATURES', { x: marginX, y, size: 10, font: fontBold, color: navy });
          y -= 6;
          page.drawLine({
            start: { x: marginX, y },
            end: { x: pageW - marginX, y },
            thickness: 1,
            color: border,
          });
          y -= 18;

          for (const sig of signatures) {
            ensureSpace(95);
            const sigParty = sig.signatureRequest?.party;
            page.drawRectangle({
              x: marginX,
              y: y - 70,
              width: contentW,
              height: 76,
              color: paper,
              borderColor: border,
              borderWidth: 1,
            });
            page.drawText(
              safePdfText(`${sigParty?.name || sig.typedName || 'Signer'} (${sigParty?.role || 'SIGNER'})`),
              { x: marginX + 12, y: y - 14, size: 10, font: fontBold, color: navy },
            );
            page.drawText(safePdfText(`Email: ${sigParty?.email || '—'}`), {
              x: marginX + 12,
              y: y - 29,
              size: 8.5,
              font: fontRegular,
              color: muted,
            });
            page.drawText(
              safePdfText(`Signed at: ${sig.signedAt.toISOString()}   |   Method: ${sig.signatureType}`),
              { x: marginX + 12, y: y - 43, size: 8, font: fontMono, color: ink },
            );
            page.drawText(
              safePdfText(`Consent hash: ${(sig.documentSha256 || version.contentHash).slice(0, 48)}`),
              { x: marginX + 12, y: y - 56, size: 7.5, font: fontMono, color: muted },
            );

            // Attempt embedding PNG/JPEG signature image if available
            let embedded = false;
            if (sig.storageKey) {
              try {
                const stream = await storageService.getObjectStream(sig.storageKey);
                const chunks: Buffer[] = [];
                for await (const ch of stream) {
                  chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
                }
                const imgBytes = Buffer.concat(chunks);
                const isPng = imgBytes.subarray(0, 4).toString('hex') === '89504e47';
                const img = isPng
                  ? await pdfDoc.embedPng(imgBytes)
                  : await pdfDoc.embedJpg(imgBytes);
                const scaled = img.scaleToFit(120, 42);
                page.drawImage(img, {
                  x: pageW - marginX - scaled.width - 12,
                  y: y - 52,
                  width: scaled.width,
                  height: scaled.height,
                });
                embedded = true;
              } catch {
                embedded = false;
              }
            }
            if (!embedded && sig.typedName) {
              page.drawText(safePdfText(sig.typedName).slice(0, 26), {
                x: pageW - marginX - 150,
                y: y - 34,
                size: 13,
                font: fontBold,
                color: navy,
              });
            }

            y -= 86;
          }

          if (auditEvents.length > 0) {
            ensureSpace(50);
            y -= 6;
            page.drawText('AUDIT EVENT CHAIN SUMMARY', {
              x: marginX,
              y,
              size: 10,
              font: fontBold,
              color: navy,
            });
            y -= 6;
            page.drawLine({
              start: { x: marginX, y },
              end: { x: pageW - marginX, y },
              thickness: 1,
              color: border,
            });
            y -= 16;

            for (const ev of auditEvents.slice(-20)) {
              ensureSpace(16);
              page.drawText(
                safePdfText(
                  `#${ev.seq} ${ev.eventType} | ${ev.createdAt.toISOString()} | ${ev.eventHash.slice(0, 16)}...`,
                ),
                { x: marginX, y, size: 7.5, font: fontMono, color: muted },
              );
              y -= 12;
            }
          }

          ensureSpace(36);
          y -= 12;
          page.drawText(
            'Notice: Basic electronic signature record. Legal validity depends on jurisdiction and document type.',
            { x: marginX, y, size: 8, font: fontRegular, color: muted },
          );
        }

        // Running Page Footers
        const pages = pdfDoc.getPages();
        pages.forEach((p, idx) => {
          p.drawLine({
            start: { x: marginX, y: 42 },
            end: { x: pageW - marginX, y: 42 },
            thickness: 0.5,
            color: border,
          });
          p.drawText(safePdfText(`Agree2Met  |  ${agreement.referenceNumber}  |  v${version.versionNumber}`), {
            x: marginX,
            y: 28,
            size: 7.5,
            font: fontRegular,
            color: muted,
          });
          p.drawText(`Page ${idx + 1} of ${pages.length}`, {
            x: pageW - marginX - 58,
            y: 28,
            size: 7.5,
            font: fontRegular,
            color: muted,
          });
        });

        const pdfBytes = Buffer.from(await pdfDoc.save());
        const sha256 = crypto.createHash('sha256').update(pdfBytes).digest('hex');
        const prefix = isExecuted ? 'executed' : 'documents';
        const storageKey = `${prefix}/${agreement.organizationId}/${agreement.id}/${docRow.id}.pdf`;

        await storageService.putObject(storageKey, pdfBytes, 'application/pdf');

        const updated = await prisma.agreementDocument.update({
          where: { id: docRow.id },
          data: {
            status: 'READY',
            storageKey,
            fileSizeBytes: BigInt(pdfBytes.length),
            sha256,
            pageCount: pages.length,
            generatedAt: new Date(),
            errorCode: null,
            errorMessage: null,
          },
        });

        logger.info(
          {
            documentId: updated.id,
            agreementId: agreement.id,
            documentType: updated.documentType,
            engine: 'pdf-lib',
            pageCount: pages.length,
            fileSizeBytes: pdfBytes.length,
          },
          'Agreement PDF rendered via pdf-lib',
        );

        return {
          documentId: updated.id,
          status: updated.status,
          storageKey: updated.storageKey,
          sha256: updated.sha256,
          pageCount: updated.pageCount,
        };
      } catch (err) {
        logger.error(
          { documentId: docRow.id, err: sanitizeErrorForLog(err) },
          'pdf-lib document rendering failed',
        );
        await prisma.agreementDocument
          .update({
            where: { id: docRow.id },
            data: {
              status: 'FAILED',
              errorCode: 'PDF_RENDER_FAILED',
              errorMessage: 'Document PDF rendering failed. Please retry shortly.',
            },
          })
          .catch(() => {});
        throw err;
      }
    });
  }
}

export const pdfLiteService = new PdfLiteService();

import crypto from 'node:crypto';
import { prisma } from '../config/db.js';
import { auditService, canonicalStringify } from './audit.service.js';
import { buildVersionSnapshotPayload, computeVersionSnapshotHash } from './agreement.service.js';
import { referenceNumberService } from './reference-number.service.js';
import { AppError, ForbiddenError, NotFoundError } from '../errors/app-error.js';

export interface WordDiffSegment {
  type: 'equal' | 'added' | 'removed';
  value: string;
}

export interface ClauseDiffItem {
  status: 'ADDED' | 'REMOVED' | 'MODIFIED' | 'UNCHANGED';
  sectionNumber: string;
  title: string;
  fromTitle?: string;
  toTitle?: string;
  fromContent?: string;
  toContent?: string;
  wordDiff: WordDiffSegment[];
}

export interface PartyDiffItem {
  status: 'ADDED' | 'REMOVED' | 'MODIFIED' | 'UNCHANGED';
  email: string;
  name: string;
  changedFields: string[];
  from?: Record<string, any> | null;
  to?: Record<string, any> | null;
}

/**
 * Computes a deterministic LCS word-level diff preserving whitespace tokens cleanly.
 */
export function computeWordDiff(oldText: string, newText: string): WordDiffSegment[] {
  const aTokens = (oldText || '').match(/\S+\s*/g) || [];
  const bTokens = (newText || '').match(/\S+\s*/g) || [];

  // Bound DP matrix size for extremely large clauses (> 1500 words) using line-level split fallback
  if (aTokens.length * bTokens.length > 600_000) {
    if (oldText === newText) {
      return [{ type: 'equal', value: oldText || '' }];
    }
    const segs: WordDiffSegment[] = [];
    if (oldText) segs.push({ type: 'removed', value: oldText });
    if (newText) segs.push({ type: 'added', value: newText });
    return segs;
  }

  const m = aTokens.length;
  const n = bTokens.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (aTokens[i] === bTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: WordDiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aTokens[i] === bTokens[j]) {
      raw.push({ type: 'equal', value: aTokens[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'removed', value: aTokens[i] });
      i++;
    } else {
      raw.push({ type: 'added', value: bTokens[j] });
      j++;
    }
  }
  while (i < m) raw.push({ type: 'removed', value: aTokens[i++] });
  while (j < n) raw.push({ type: 'added', value: bTokens[j++] });

  // Merge adjacent segments of identical type
  const merged: WordDiffSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.value += seg.value;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

export class VersionOpsService {
  /**
   * Restores any historical agreement version snapshot as a BRAND NEW draft agreement.
   * Never mutates the original agreement, creates a new reference number and rowVersion=1,
   * copies only parties, clauses, and payment terms, and explicitly omits attachments,
   * signatures, requests, documents, and audit history from the new draft.
   */
  public async restoreVersionAsNewDraft(
    organizationId: string,
    userId: string,
    userRole: string,
    actorName: string,
    actorEmail: string,
    agreementId: string,
    versionNumber: number,
    options: { titleSuffix?: string } = {},
    idempotencyKey?: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    if (userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers cannot restore agreement versions.');
    }

    if (idempotencyKey) {
      const requestPayload = { agreementId, versionNumber, options, organizationId, action: 'RESTORE_VERSION' };
      const requestHash = crypto.createHash('sha256').update(canonicalStringify(requestPayload)).digest('hex');

      const existingKey = await prisma.idempotencyKey.findUnique({
        where: { uq_org_idempotency_key: { organizationId, key: idempotencyKey } },
      });

      if (existingKey) {
        if (existingKey.expiresAt < new Date()) {
          await prisma.idempotencyKey.delete({ where: { id: existingKey.id } });
        } else if (existingKey.requestHash === requestHash) {
          return {
            agreement: existingKey.responseBody,
            isReplay: true,
            status: existingKey.responseStatus,
          };
        } else {
          throw new AppError(
            'Idempotency key already used with a different request payload.',
            422,
            'IDEMPOTENCY_CONFLICT',
          );
        }
      }
    }

    const source = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: {
        id: true,
        organizationId: true,
        referenceNumber: true,
        categoryId: true,
        title: true,
        deletedAt: true,
      },
    });

    if (!source || source.organizationId !== organizationId || source.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    const version = await prisma.agreementVersion.findUnique({
      where: { uq_agreement_version: { agreementId, versionNumber } },
    });

    if (!version) {
      throw new NotFoundError(`Version ${versionNumber} not found for this agreement.`);
    }

    const snap = (version.content as any) || {};
    const targetCategoryId = snap.categoryId || source.categoryId;

    // Validate category still exists and is accessible to this org; fall back cleanly if removed/inaccessible
    const validCategory = await prisma.agreementCategory.findFirst({
      where: {
        id: targetCategoryId,
        OR: [{ organizationId: null, isSystemDefault: true }, { organizationId }],
      },
      select: { id: true },
    });
    const resolvedCategoryId = validCategory?.id || source.categoryId;

    const suffix = options.titleSuffix?.trim() || `(restored v${versionNumber})`;
    const baseTitle = (snap.title || source.title || 'Untitled Agreement').trim();
    const newTitle = `${baseTitle} ${suffix}`.slice(0, 300);

    const partiesInput = Array.isArray(snap.parties) ? snap.parties : [];
    const clausesInput = Array.isArray(snap.clauses) ? snap.clauses : [];
    const paymentTermsInput = snap.paymentTerms || null;

    const referenceNumber = await referenceNumberService.getNextReferenceNumber(organizationId);

    const created = await prisma.$transaction(async (tx) => {
      const newAgreement = await tx.agreement.create({
        data: {
          referenceNumber,
          organizationId,
          creatorId: userId,
          categoryId: resolvedCategoryId,
          title: newTitle,
          description: snap.description ?? null,
          status: 'DRAFT',
          signingOrder: snap.signingOrder || 'PARALLEL',
          totalSignersCount: partiesInput.filter((p: any) => (p.role || 'SIGNER') === 'SIGNER').length,
          completedSignersCount: 0,
          effectiveDate: snap.effectiveDate ? new Date(snap.effectiveDate) : null,
          expirationDate: snap.expirationDate ? new Date(snap.expirationDate) : null,
          rowVersion: 1,
        },
      });

      if (partiesInput.length > 0) {
        await tx.agreementParty.createMany({
          data: partiesInput.map((p: any, idx: number) => ({
            agreementId: newAgreement.id,
            name: String(p.name || 'Party').slice(0, 255),
            companyName: p.companyName ? String(p.companyName).slice(0, 255) : null,
            email: String(p.email || 'unknown@example.com').toLowerCase().slice(0, 255),
            phone: p.phone ? String(p.phone).slice(0, 50) : null,
            role: p.role || 'SIGNER',
            partyType: p.partyType || 'COUNTERPARTY',
            signingSequence: Number(p.signingSequence) || idx + 1,
            status: 'PENDING',
          })),
        });
      }

      if (clausesInput.length > 0) {
        await tx.agreementClause.createMany({
          data: clausesInput.map((c: any, idx: number) => ({
            agreementId: newAgreement.id,
            sectionNumber: String(c.sectionNumber || `${idx + 1}.0`).slice(0, 20),
            title: String(c.title || 'Clause').slice(0, 300),
            content: String(c.content || ''),
            isStandardClause: c.isStandardClause ?? true,
            isMandatory: c.isMandatory ?? true,
            displayOrder: Number(c.displayOrder) || idx + 1,
          })),
        });
      }

      if (paymentTermsInput) {
        await tx.agreementPaymentTerm.create({
          data: {
            agreementId: newAgreement.id,
            totalAmount: paymentTermsInput.totalAmount != null ? paymentTermsInput.totalAmount : null,
            currency: paymentTermsInput.currency || 'USD',
            paymentSchedule: paymentTermsInput.paymentSchedule || 'MILESTONE',
            billingNotes: paymentTermsInput.billingNotes || null,
            milestones: Array.isArray(paymentTermsInput.milestones) ? paymentTermsInput.milestones : [],
          },
        });
      }

      const fullRestored = await tx.agreement.findUnique({
        where: { id: newAgreement.id },
        include: {
          parties: { orderBy: { signingSequence: 'asc' } },
          clauses: { orderBy: { displayOrder: 'asc' } },
          paymentTerms: true,
          category: true,
        },
      });

      const v1Payload = buildVersionSnapshotPayload(fullRestored, 1);
      const v1Hash = computeVersionSnapshotHash(v1Payload);

      await tx.agreementVersion.create({
        data: {
          agreementId: newAgreement.id,
          versionNumber: 1,
          canonicalVersion: 1,
          content: v1Payload,
          contentHash: v1Hash,
          createdBy: userId,
          changeSummary: `Restored from ${source.referenceNumber} v${versionNumber}`,
        },
      });

      // Audit event on NEW draft
      await auditService.createEvent(
        {
          agreementId: newAgreement.id,
          eventType: 'AGREEMENT_CREATED',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            referenceNumber,
            title: newAgreement.title,
            restoredFromAgreementId: source.id,
            restoredFromReference: source.referenceNumber,
            restoredFromVersion: versionNumber,
          },
        },
        tx,
      );

      // Audit event on SOURCE agreement
      await auditService.createEvent(
        {
          agreementId: source.id,
          eventType: 'VERSION_RESTORED_TO_NEW_DRAFT',
          actorType: 'USER',
          actorId: userId,
          actorName,
          actorEmail,
          ipAddress,
          userAgent,
          payload: {
            sourceVersionNumber: versionNumber,
            newAgreementId: newAgreement.id,
            newReferenceNumber: referenceNumber,
          },
        },
        tx,
      );

      await tx.activityLog.create({
        data: {
          organizationId,
          userId,
          action: 'RESTORE_AGREEMENT_VERSION',
          entityType: 'AGREEMENT',
          entityId: newAgreement.id,
          ipAddress,
          metadata: {
            sourceAgreementId: source.id,
            sourceVersionNumber: versionNumber,
            newReferenceNumber: referenceNumber,
          },
        },
      });

      if (idempotencyKey) {
        const requestPayload = { agreementId, versionNumber, options, organizationId, action: 'RESTORE_VERSION' };
        const requestHash = crypto.createHash('sha256').update(canonicalStringify(requestPayload)).digest('hex');
        await tx.idempotencyKey.create({
          data: {
            key: idempotencyKey,
            organizationId,
            userId,
            requestHash,
            responseStatus: 201,
            responseBody: fullRestored as any,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }

      return fullRestored;
    });

    return {
      agreement: created,
      isReplay: false,
      status: 201,
    };
  }

  /**
   * Computes a structured comparison diff between two immutable AgreementVersion snapshots.
   */
  public async compareVersions(
    organizationId: string,
    agreementId: string,
    fromVersionNum: number,
    toVersionNum: number,
  ) {
    const agreement = await prisma.agreement.findUnique({
      where: { id: agreementId },
      select: { organizationId: true, deletedAt: true },
    });

    if (!agreement || agreement.organizationId !== organizationId || agreement.deletedAt !== null) {
      throw new NotFoundError('Agreement not found.');
    }

    const [fromVer, toVer] = await Promise.all([
      prisma.agreementVersion.findUnique({
        where: { uq_agreement_version: { agreementId, versionNumber: fromVersionNum } },
      }),
      prisma.agreementVersion.findUnique({
        where: { uq_agreement_version: { agreementId, versionNumber: toVersionNum } },
      }),
    ]);

    if (!fromVer) throw new NotFoundError(`Version ${fromVersionNum} not found.`);
    if (!toVer) throw new NotFoundError(`Version ${toVersionNum} not found.`);

    const a: any = fromVer.content || {};
    const b: any = toVer.content || {};

    // 1. Metadata diff
    const metadataFields = ['title', 'description', 'categoryId', 'signingOrder', 'effectiveDate', 'expirationDate'];
    const metadataChanges = metadataFields
      .filter((f) => JSON.stringify(a[f] ?? null) !== JSON.stringify(b[f] ?? null))
      .map((field) => ({
        field,
        from: a[field] ?? null,
        to: b[field] ?? null,
      }));

    // 2. Clauses structured + word-level diff
    const aClauses: any[] = Array.isArray(a.clauses) ? a.clauses : [];
    const bClauses: any[] = Array.isArray(b.clauses) ? b.clauses : [];
    const clausesDiff: ClauseDiffItem[] = [];
    const matchedBIdx = new Set<number>();

    for (let i = 0; i < aClauses.length; i++) {
      const ca = aClauses[i];
      // Match by sectionNumber+title first, then sectionNumber
      let bIdx = bClauses.findIndex(
        (cb, j) => !matchedBIdx.has(j) && cb.sectionNumber === ca.sectionNumber && cb.title === ca.title,
      );
      if (bIdx === -1) {
        bIdx = bClauses.findIndex((cb, j) => !matchedBIdx.has(j) && cb.sectionNumber === ca.sectionNumber);
      }

      if (bIdx === -1) {
        clausesDiff.push({
          status: 'REMOVED',
          sectionNumber: ca.sectionNumber || `${i + 1}.0`,
          title: ca.title,
          fromTitle: ca.title,
          fromContent: ca.content || '',
          wordDiff: computeWordDiff(ca.content || '', ''),
        });
      } else {
        matchedBIdx.add(bIdx);
        const cb = bClauses[bIdx];
        const titleChanged = (ca.title || '') !== (cb.title || '');
        const contentChanged = (ca.content || '') !== (cb.content || '');
        const status = titleChanged || contentChanged ? 'MODIFIED' : 'UNCHANGED';
        clausesDiff.push({
          status,
          sectionNumber: cb.sectionNumber || ca.sectionNumber || `${i + 1}.0`,
          title: cb.title,
          fromTitle: ca.title,
          toTitle: cb.title,
          fromContent: ca.content || '',
          toContent: cb.content || '',
          wordDiff: computeWordDiff(ca.content || '', cb.content || ''),
        });
      }
    }

    for (let j = 0; j < bClauses.length; j++) {
      if (matchedBIdx.has(j)) continue;
      const cb = bClauses[j];
      clausesDiff.push({
        status: 'ADDED',
        sectionNumber: cb.sectionNumber || `${j + 1}.0`,
        title: cb.title,
        toTitle: cb.title,
        toContent: cb.content || '',
        wordDiff: computeWordDiff('', cb.content || ''),
      });
    }

    // 3. Parties diff by lowercased email
    const aParties: any[] = Array.isArray(a.parties) ? a.parties : [];
    const bParties: any[] = Array.isArray(b.parties) ? b.parties : [];
    const aPartyMap = new Map(aParties.map((p) => [String(p.email).toLowerCase(), p]));
    const bPartyMap = new Map(bParties.map((p) => [String(p.email).toLowerCase(), p]));
    const allEmails = Array.from(new Set([...aPartyMap.keys(), ...bPartyMap.keys()]));

    const partiesDiff: PartyDiffItem[] = allEmails.map((email) => {
      const pa = aPartyMap.get(email) || null;
      const pb = bPartyMap.get(email) || null;
      if (!pa && pb) {
        return { status: 'ADDED', email, name: pb.name, changedFields: [], from: null, to: pb };
      }
      if (pa && !pb) {
        return { status: 'REMOVED', email, name: pa.name, changedFields: [], from: pa, to: null };
      }
      const changedFields = ['name', 'companyName', 'phone', 'role', 'partyType', 'signingSequence'].filter(
        (k) => JSON.stringify(pa[k] ?? null) !== JSON.stringify(pb[k] ?? null),
      );
      return {
        status: changedFields.length > 0 ? 'MODIFIED' : 'UNCHANGED',
        email,
        name: pb.name || pa.name,
        changedFields,
        from: pa,
        to: pb,
      };
    });

    // 4. Payment terms diff
    const ptA = a.paymentTerms || null;
    const ptB = b.paymentTerms || null;
    const paymentChanged = canonicalStringify(ptA) !== canonicalStringify(ptB);

    // 5. Attachments manifest diff (for canonicalVersion >= 2)
    const attA: any[] = Array.isArray(a.attachments) ? a.attachments : [];
    const attB: any[] = Array.isArray(b.attachments) ? b.attachments : [];
    const attMapA = new Map(attA.map((x) => [x.sha256 || x.id, x]));
    const attMapB = new Map(attB.map((x) => [x.sha256 || x.id, x]));
    const allAttKeys = Array.from(new Set([...attMapA.keys(), ...attMapB.keys()]));
    const attachmentsDiff = allAttKeys.map((key) => {
      const aa = attMapA.get(key) || null;
      const ab = attMapB.get(key) || null;
      if (!aa && ab) return { status: 'ADDED', filename: ab.sanitizedFilename, sha256: ab.sha256, from: null, to: ab };
      if (aa && !ab) return { status: 'REMOVED', filename: aa.sanitizedFilename, sha256: aa.sha256, from: aa, to: null };
      const modified = aa.sanitizedFilename !== ab.sanitizedFilename;
      return {
        status: modified ? 'MODIFIED' : 'UNCHANGED',
        filename: ab.sanitizedFilename,
        sha256: ab.sha256,
        from: aa,
        to: ab,
      };
    });

    return {
      agreementId,
      fromVersion: {
        versionNumber: fromVer.versionNumber,
        canonicalVersion: fromVer.canonicalVersion,
        contentHash: fromVer.contentHash,
        createdAt: fromVer.createdAt.toISOString(),
        changeSummary: fromVer.changeSummary,
      },
      toVersion: {
        versionNumber: toVer.versionNumber,
        canonicalVersion: toVer.canonicalVersion,
        contentHash: toVer.contentHash,
        createdAt: toVer.createdAt.toISOString(),
        changeSummary: toVer.changeSummary,
      },
      metadataChanges,
      clausesDiff,
      partiesDiff,
      paymentTermsDiff: {
        changed: paymentChanged,
        from: ptA,
        to: ptB,
      },
      attachmentsDiff,
      summary: {
        metadataChangedCount: metadataChanges.length,
        clausesAdded: clausesDiff.filter((c) => c.status === 'ADDED').length,
        clausesRemoved: clausesDiff.filter((c) => c.status === 'REMOVED').length,
        clausesModified: clausesDiff.filter((c) => c.status === 'MODIFIED').length,
        partiesChanged: partiesDiff.filter((p) => p.status !== 'UNCHANGED').length,
        paymentChanged,
        attachmentsChanged: attachmentsDiff.filter((x) => x.status !== 'UNCHANGED').length,
      },
    };
  }
}

export const versionOpsService = new VersionOpsService();

import { Prisma } from '@prisma/client';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { AppError, ForbiddenError, NotFoundError } from '../../errors/app-error.js';
import { logger } from '../../utils/logger.js';
import { auditService } from '../audit.service.js';
import { ChecklistEvaluationResult, evaluateCategoryChecklist, MissingChecklistItem } from './checklist.js';
import {
  AIProvider,
  AiProviderError,
  createConfiguredProvider,
} from './provider.js';
import {
  AI_LEGAL_DISCLAIMER,
  AI_OUTPUT_JSON_SCHEMAS,
  AiMode,
  buildSystemPrompt,
  buildUntrustedPromptEnvelope,
  parseAndSanitizeModeOutput,
} from './prompts.js';
import { redactText, sanitizeTitleText, stripHtmlToText } from './redactor.js';

export interface AiExecutionInput {
  mode: AiMode;
  prompt?: string;
  clauseTitle?: string;
  clauseText?: string;
  agreementId?: string;
  categoryId?: string;
  conversationId?: string;
  draftContext?: {
    title?: string;
    categorySlug?: string;
    clauses?: Array<{ sectionNumber?: string; title: string; content: string }>;
  };
  signal?: AbortSignal;
  ipAddress?: string;
  userAgent?: string;
}

export interface Clock {
  now(): Date;
}

const defaultClock: Clock = {
  now: () => new Date(),
};

function getUtcDayKey(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function getSecondsUntilUtcMidnight(now: Date): number {
  const nextMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
  return Math.max(1, Math.ceil((nextMidnight - now.getTime()) / 1000));
}

function deriveSummaryText(mode: AiMode, structured: Record<string, unknown>): string {
  switch (mode) {
    case 'draft-clause':
      return `${structured.title || 'Draft Clause'}\n\n${structured.clauseText || ''}`.trim();
    case 'explain-clause':
      return String(structured.summary || '');
    case 'summarize':
      return String(structured.executiveSummary || '');
    case 'review-risks':
      return String(structured.overallRiskSummary || '');
    case 'chat':
      return String(structured.reply || '');
  }
}

export class AiService {
  private providerOverride: AIProvider | null = null;
  private clock: Clock = defaultClock;
  private retryDelayMs = 250;

  // Circuit breaker state
  private consecutiveFailures = 0;
  private circuitOpenUntilMs = 0;
  private readonly circuitFailureThreshold = 5;
  private readonly circuitCooldownMs = 60_000;

  // Fallback in-memory hourly counter if Redis is disconnected during isolated unit tests
  private memoryHourlyCounters = new Map<string, { count: number; expiresAt: number }>();

  public setProviderForTests(provider: AIProvider | null): void {
    this.providerOverride = provider;
  }

  public setClock(clock: Clock): void {
    this.clock = clock;
  }

  public resetClock(): void {
    this.clock = defaultClock;
  }

  public setRetryDelayMsForTests(ms: number): void {
    this.retryDelayMs = ms;
  }

  public resetCircuitBreakerForTests(): void {
    this.consecutiveFailures = 0;
    this.circuitOpenUntilMs = 0;
  }

  public clearRateLimitCacheForTests(): void {
    this.memoryHourlyCounters.clear();
  }

  private getProvider(): AIProvider {
    return this.providerOverride ?? createConfiguredProvider();
  }

  private assertProviderConfigured(provider: AIProvider): void {
    if (provider.name === 'gemini') {
      if (!env.AI_API_KEY?.trim() || !env.AI_MODEL?.trim()) {
        throw new AppError(
          'AI assistant is not configured on this server (missing AI_API_KEY or AI_MODEL).',
          503,
          'AI_NOT_CONFIGURED',
        );
      }
    }
  }

  public async getOrgAiSettings(organizationId: string) {
    const row = await prisma.organizationAiSetting.findUnique({
      where: { organizationId },
    });

    return {
      organizationId,
      aiEnabled: row?.aiEnabled ?? false,
      enabledBy: row?.enabledBy ?? null,
      enabledAt: row?.enabledAt?.toISOString() ?? null,
      dataNoticeVersion: row?.dataNoticeVersion ?? 'v1',
      disclaimer: AI_LEGAL_DISCLAIMER,
      privacyNotice:
        'When AI features are enabled, agreement text submitted for AI analysis is redacted to remove emails, phone numbers, and government ID patterns before being sent to the configured AI provider.',
      limits: {
        userPerHour: env.AI_RATE_LIMIT_USER_PER_HOUR,
        orgPerDay: env.AI_QUOTA_ORG_PER_DAY,
        maxInputChars: env.AI_MAX_INPUT_CHARS,
      },
    };
  }

  public async updateOrgAiSettings(
    organizationId: string,
    userId: string,
    userRole: string,
    input: { aiEnabled: boolean; dataNoticeVersion?: string },
  ) {
    if (userRole !== 'OWNER' && userRole !== 'ADMIN') {
      throw new ForbiddenError('Only organization owners or admins can update AI settings.');
    }

    const now = this.clock.now();
    const saved = await prisma.$transaction(async (tx) => {
      const updated = await tx.organizationAiSetting.upsert({
        where: { organizationId },
        update: {
          aiEnabled: input.aiEnabled,
          enabledBy: input.aiEnabled ? userId : null,
          enabledAt: input.aiEnabled ? now : null,
          dataNoticeVersion: input.dataNoticeVersion ?? 'v1',
        },
        create: {
          organizationId,
          aiEnabled: input.aiEnabled,
          enabledBy: input.aiEnabled ? userId : null,
          enabledAt: input.aiEnabled ? now : null,
          dataNoticeVersion: input.dataNoticeVersion ?? 'v1',
        },
      });

      await tx.activityLog.create({
        data: {
          organizationId,
          userId,
          action: input.aiEnabled ? 'AI_SETTINGS_ENABLED' : 'AI_SETTINGS_DISABLED',
          entityType: 'ORGANIZATION',
          entityId: organizationId,
          metadata: {
            aiEnabled: updated.aiEnabled,
            dataNoticeVersion: updated.dataNoticeVersion,
          } as Prisma.InputJsonValue,
        },
      });

      return updated;
    });

    logger.info(
      { organizationId, userId, aiEnabled: saved.aiEnabled, dataNoticeVersion: saved.dataNoticeVersion },
      'Organization AI settings updated',
    );

    return this.getOrgAiSettings(organizationId);
  }

  private async ensureOrgAiEnabled(organizationId: string): Promise<void> {
    const setting = await prisma.organizationAiSetting.findUnique({
      where: { organizationId },
      select: { aiEnabled: true },
    });

    if (!setting?.aiEnabled) {
      throw new AppError(
        'AI assistant is currently disabled for this organization. Ask an organization admin or owner to enable it in Organization Settings.',
        403,
        'AI_DISABLED_FOR_ORGANIZATION',
      );
    }
  }

  private async checkAndConsumeHourlyRateLimit(organizationId: string, userId: string): Promise<void> {
    const limit = env.AI_RATE_LIMIT_USER_PER_HOUR;
    const now = this.clock.now();
    const hourWindow = Math.floor(now.getTime() / 3_600_000);
    const key = `ai:rl:user:${organizationId}:${userId}:${hourWindow}`;
    const secondsLeftInHour = Math.max(1, Math.ceil(((hourWindow + 1) * 3_600_000 - now.getTime()) / 1000));

    try {
      if (redis.status === 'wait') {
        await redis.connect().catch(() => {});
      }
      if (redis.status === 'ready') {
        const count = await redis.incr(key);
        if (count === 1) {
          await redis.expire(key, secondsLeftInHour + 60);
        }
        if (count > limit) {
          throw new AppError(
            `You have reached the hourly AI request limit (${limit}/hour). Please try again later.`,
            429,
            'AI_RATE_LIMIT_EXCEEDED',
            undefined,
            secondsLeftInHour,
          );
        }
        return;
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      // Fallback safely to in-memory counter if Redis is unavailable in unit test environment
    }

    const existing = this.memoryHourlyCounters.get(key);
    const current = existing && existing.expiresAt > now.getTime() ? existing.count + 1 : 1;
    this.memoryHourlyCounters.set(key, {
      count: current,
      expiresAt: (hourWindow + 1) * 3_600_000,
    });
    if (current > limit) {
      throw new AppError(
        `You have reached the hourly AI request limit (${limit}/hour). Please try again later.`,
        429,
        'AI_RATE_LIMIT_EXCEEDED',
        undefined,
        secondsLeftInHour,
      );
    }
  }

  private async checkOrgDailyQuota(organizationId: string): Promise<void> {
    const now = this.clock.now();
    const dayKey = getUtcDayKey(now);
    const limit = env.AI_QUOTA_ORG_PER_DAY;

    const aggregate = await prisma.aiUsageDaily.aggregate({
      where: { organizationId, day: dayKey },
      _sum: { requestCount: true },
    });

    const usedToday = aggregate._sum.requestCount ?? 0;
    if (usedToday >= limit) {
      throw new AppError(
        `Your organization has reached its daily AI quota (${limit} requests/day).`,
        429,
        'AI_ORG_DAILY_QUOTA_EXCEEDED',
        undefined,
        getSecondsUntilUtcMidnight(now),
      );
    }
  }

  /**
   * Builds redacted agreement text & deterministic checklist evaluation strictly from safe DB columns.
   * NEVER selects signing tokens, access codes, audit hashes, storage keys, or raw party emails/phones.
   */
  private async buildSafeAgreementContext(params: {
    organizationId: string;
    agreementId?: string;
    categoryId?: string;
    draftContext?: AiExecutionInput['draftContext'];
  }): Promise<{
    agreementRecordId: string | null;
    agreementTitle: string | null;
    contextBlock: string | null;
    checklist: ChecklistEvaluationResult;
    redactionCounts: { emails: number; phones: number; govtIds: number };
  }> {
    const totalRedactions = { emails: 0, phones: 0, govtIds: 0 };
    const trackRedaction = (raw: string): string => {
      const res = redactText(raw);
      totalRedactions.emails += res.counts.emails;
      totalRedactions.phones += res.counts.phones;
      totalRedactions.govtIds += res.counts.govtIds;
      return res.redactedText;
    };

    if (params.agreementId) {
      const ag = await prisma.agreement.findFirst({
        where: { id: params.agreementId, organizationId: params.organizationId, deletedAt: null },
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          signingOrder: true,
          effectiveDate: true,
          expirationDate: true,
          categoryId: true,
          category: { select: { id: true, name: true, slug: true } },
          clauses: {
            select: { sectionNumber: true, title: true, content: true },
            orderBy: { displayOrder: 'asc' },
          },
          paymentTerms: {
            select: { totalAmount: true, currency: true, paymentSchedule: true, billingNotes: true },
          },
          parties: {
            select: { role: true, partyType: true, status: true },
            orderBy: { signingSequence: 'asc' },
          },
        },
      });

      if (!ag) {
        throw new NotFoundError('Agreement not found.');
      }

      const checklist = await evaluateCategoryChecklist({
        categoryId: ag.categoryId,
        categorySlug: ag.category?.slug,
        categoryName: ag.category?.name,
        clauses: ag.clauses,
      });

      const lines: string[] = [
        `Title: ${trackRedaction(ag.title)}`,
        `Category: ${ag.category?.name || 'General'} (${ag.category?.slug || 'custom'})`,
        `Status: ${ag.status} | Signing Order: ${ag.signingOrder}`,
      ];

      if (ag.effectiveDate) {
        lines.push(`Effective Date: ${ag.effectiveDate.toISOString().slice(0, 10)}`);
      }
      if (ag.expirationDate) {
        lines.push(`Expiration Date: ${ag.expirationDate.toISOString().slice(0, 10)}`);
      }
      if (ag.description) {
        lines.push(`Description: ${trackRedaction(ag.description)}`);
      }
      if (ag.parties.length > 0) {
        const rolesSummary = ag.parties
          .map((p, idx) => `Party ${idx + 1} (${p.partyType}, Role: ${p.role})`)
          .join('; ');
        lines.push(`Roles Involved (names/emails stripped): ${rolesSummary}`);
      }
      if (ag.paymentTerms) {
        lines.push(
          `Payment Terms: ${ag.paymentTerms.currency} ${ag.paymentTerms.totalAmount?.toString() ?? 'N/A'} (${ag.paymentTerms.paymentSchedule})`,
        );
        if (ag.paymentTerms.billingNotes) {
          lines.push(`Billing Notes: ${trackRedaction(ag.paymentTerms.billingNotes)}`);
        }
      }

      if (ag.clauses.length > 0) {
        lines.push('', 'Clauses:');
        for (const c of ag.clauses) {
          lines.push(`[${c.sectionNumber}] ${trackRedaction(c.title)}`);
          lines.push(trackRedaction(c.content));
        }
      }

      return {
        agreementRecordId: ag.id,
        agreementTitle: ag.title,
        contextBlock: lines.join('\n'),
        checklist,
        redactionCounts: totalRedactions,
      };
    }

    // Inline unsaved draft context (e.g. from Wizard before save or direct category selection)
    let resolvedCategory: { id: string; slug: string; name: string } | null = null;
    if (params.categoryId) {
      resolvedCategory = await prisma.agreementCategory.findFirst({
        where: {
          id: params.categoryId,
          OR: [{ organizationId: null }, { organizationId: params.organizationId }],
        },
        select: { id: true, slug: true, name: true },
      });
    } else if (params.draftContext?.categorySlug) {
      resolvedCategory = await prisma.agreementCategory.findFirst({
        where: {
          slug: params.draftContext.categorySlug,
          OR: [{ organizationId: null }, { organizationId: params.organizationId }],
        },
        select: { id: true, slug: true, name: true },
      });
    }

    const draftClauses = params.draftContext?.clauses || [];
    const checklist: ChecklistEvaluationResult = resolvedCategory
      ? await evaluateCategoryChecklist({
          categoryId: resolvedCategory.id,
          categorySlug: resolvedCategory.slug,
          categoryName: resolvedCategory.name,
          clauses: draftClauses,
        })
      : {
          hasChecklist: false,
          categorySlug: null,
          categoryName: null,
          expectedCount: 0,
          presentCount: 0,
          presentSections: [],
          missingSections: [],
        };

    const lines: string[] = [];
    if (params.draftContext?.title) {
      lines.push(`Draft Title: ${trackRedaction(params.draftContext.title)}`);
    }
    if (resolvedCategory) {
      lines.push(`Category: ${resolvedCategory.name} (${resolvedCategory.slug})`);
    }
    if (draftClauses.length > 0) {
      lines.push('', 'Draft Clauses:');
      for (const c of draftClauses) {
        lines.push(`[${c.sectionNumber || 'Clause'}] ${trackRedaction(c.title)}`);
        lines.push(trackRedaction(c.content));
      }
    }

    return {
      agreementRecordId: null,
      agreementTitle: params.draftContext?.title || null,
      contextBlock: lines.length > 0 ? lines.join('\n') : null,
      checklist,
      redactionCounts: totalRedactions,
    };
  }

  private async callWithResilience(
    provider: AIProvider,
    reqParams: Parameters<AIProvider['generate']>[0],
  ) {
    const nowMs = this.clock.now().getTime();
    if (this.consecutiveFailures >= this.circuitFailureThreshold && nowMs < this.circuitOpenUntilMs) {
      const retrySecs = Math.max(1, Math.ceil((this.circuitOpenUntilMs - nowMs) / 1000));
      throw new AppError(
        'AI service is temporarily paused after repeated upstream errors. Please retry shortly.',
        503,
        'AI_CIRCUIT_OPEN',
        undefined,
        retrySecs,
      );
    }

    let attempt = 0;
    while (attempt < 2) {
      attempt += 1;
      try {
        const res = await provider.generate(reqParams);
        this.consecutiveFailures = 0;
        this.circuitOpenUntilMs = 0;
        return res;
      } catch (err) {
        const isCancelled = err instanceof AiProviderError && err.code === 'AI_REQUEST_CANCELLED';
        if (isCancelled) {
          throw err;
        }

        const isUnconfigured = err instanceof AiProviderError && err.code === 'AI_NOT_CONFIGURED';
        if (isUnconfigured) {
          throw err;
        }

        const isRetryable = err instanceof AiProviderError && err.retryable;
        if (isRetryable && attempt === 1) {
          if (this.retryDelayMs > 0) {
            await new Promise((r) => setTimeout(r, this.retryDelayMs));
          }
          continue;
        }

        this.consecutiveFailures += 1;
        if (this.consecutiveFailures >= this.circuitFailureThreshold) {
          this.circuitOpenUntilMs = this.clock.now().getTime() + this.circuitCooldownMs;
        }
        throw err;
      }
    }
    throw new AiProviderError('AI retry loop terminated unexpectedly.', 502, 'AI_BAD_OUTPUT', false);
  }

  public async executeAssistance(params: {
    organizationId: string;
    userId: string;
    userRole: string;
    userName: string;
    userEmail: string;
    input: AiExecutionInput;
  }) {
    const { organizationId, userId, userRole, userName, userEmail, input } = params;
    const startedMs = Date.now();

    // 1. Organization opt-in toggle & RBAC
    await this.ensureOrgAiEnabled(organizationId);

    if (input.mode === 'draft-clause' && userRole === 'VIEWER') {
      throw new ForbiddenError('Viewers have read-only access and cannot use AI clause drafting.');
    }

    // 2. Validate provider configuration before quotas
    const provider = this.getProvider();
    this.assertProviderConfigured(provider);

    // 3. Load & validate conversation ownership if continuing an existing thread
    let existingConv: {
      id: string;
      agreementId: string | null;
      messages: Array<{ role: string; content: string }>;
    } | null = null;

    if (input.conversationId) {
      existingConv = await prisma.aiConversation.findFirst({
        where: { id: input.conversationId, organizationId, userId },
        select: {
          id: true,
          agreementId: true,
          messages: {
            select: { role: true, content: true },
            orderBy: { createdAt: 'desc' },
            take: 10,
          },
        },
      });
      if (!existingConv) {
        throw new NotFoundError('AI conversation not found.');
      }
    }

    // 4. Build safe, redacted agreement context & deterministic category checklist
    const effectiveAgreementId = input.agreementId || existingConv?.agreementId || undefined;
    const context = await this.buildSafeAgreementContext({
      organizationId,
      agreementId: effectiveAgreementId,
      categoryId: input.categoryId,
      draftContext: input.draftContext,
    });

    // 5. Redact direct user prompt / clause inputs before estimating size or calling provider
    const rawUserFragments: string[] = [];
    if (input.clauseTitle) rawUserFragments.push(`Clause Title: ${input.clauseTitle}`);
    if (input.clauseText) rawUserFragments.push(`Clause Text:\n${input.clauseText}`);
    if (input.prompt) rawUserFragments.push(input.prompt);
    const defaultModePrompt =
      input.mode === 'summarize'
        ? 'Summarize the key terms and obligations of this agreement.'
        : input.mode === 'review-risks'
        ? 'Review potential risks and explain any missing sections from the category checklist.'
        : '';

    const combinedRawUser = rawUserFragments.join('\n\n').trim() || defaultModePrompt;
    if (!combinedRawUser) {
      throw new AppError('A prompt, clause text, or agreement context is required.', 400, 'VALIDATION_ERROR');
    }

    const userRedacted = redactText(combinedRawUser);

    const historyTurns = (existingConv?.messages || [])
      .slice()
      .reverse()
      .map((m) => ({
        role: m.role === 'ASSISTANT' ? ('model' as const) : ('user' as const),
        text: redactText(m.content).redactedText,
      }));

    const checklistMissing: MissingChecklistItem[] =
      input.mode === 'review-risks' || input.mode === 'summarize' ? context.checklist.missingSections : [];

    const userEnvelope = buildUntrustedPromptEnvelope({
      userInput: userRedacted.redactedText,
      agreementContextBlock: context.contextBlock,
      checklistMissing: input.mode === 'review-risks' ? checklistMissing : [],
    });

    const totalInputChars =
      userEnvelope.length + historyTurns.reduce((sum, t) => sum + t.text.length, 0);

    if (totalInputChars > env.AI_MAX_INPUT_CHARS) {
      throw new AppError(
        `Combined AI input exceeds the ${env.AI_MAX_INPUT_CHARS.toLocaleString()}-character limit (${totalInputChars.toLocaleString()} characters). Please shorten your text.`,
        413,
        'AI_INPUT_TOO_LARGE',
      );
    }

    // 6. Rate limits & daily org quota
    await this.checkAndConsumeHourlyRateLimit(organizationId, userId);
    await this.checkOrgDailyQuota(organizationId);

    // 7. Execute provider call + up to 1 JSON repair retry
    const systemPrompt = buildSystemPrompt(input.mode);
    const messagesForProvider = [...historyTurns, { role: 'user' as const, text: userEnvelope }];

    let totalInTokens = 0;
    let totalOutTokens = 0;
    let usedModel = '';
    let usedProvider = provider.name;
    let structuredResult: Record<string, unknown> | null = null;
    let failureCode: string | null = null;

    try {
      const firstGen = await this.callWithResilience(provider, {
        system: systemPrompt,
        messages: messagesForProvider,
        jsonSchema: AI_OUTPUT_JSON_SCHEMAS[input.mode],
        maxOutputTokens: 2048,
        temperature: 0.2,
        timeoutMs: env.AI_TIMEOUT_MS,
        signal: input.signal,
      });

      totalInTokens += firstGen.usage.inputTokens;
      totalOutTokens += firstGen.usage.outputTokens;
      usedModel = firstGen.model;
      usedProvider = firstGen.provider;

      try {
        structuredResult = parseAndSanitizeModeOutput(input.mode, firstGen.text, checklistMissing);
      } catch {
        // Attempt 1 repair retry asking provider to emit strict JSON matching schema
        const repairPrompt =
          'Your previous response was not valid JSON matching the required schema. Output ONLY valid JSON matching the exact schema for this mode, with no markdown prose outside the JSON object.';
        const repairGen = await this.callWithResilience(provider, {
          system: systemPrompt,
          messages: [
            ...messagesForProvider,
            { role: 'model', text: firstGen.text.slice(0, 4000) },
            { role: 'user', text: repairPrompt },
          ],
          jsonSchema: AI_OUTPUT_JSON_SCHEMAS[input.mode],
          maxOutputTokens: 2048,
          temperature: 0,
          timeoutMs: env.AI_TIMEOUT_MS,
          signal: input.signal,
        });

        totalInTokens += repairGen.usage.inputTokens;
        totalOutTokens += repairGen.usage.outputTokens;
        usedModel = repairGen.model;

        try {
          structuredResult = parseAndSanitizeModeOutput(input.mode, repairGen.text, checklistMissing);
        } catch {
          failureCode = 'AI_BAD_OUTPUT';
          throw new AppError(
            'The AI service returned an improperly formatted response. Please try again.',
            502,
            'AI_BAD_OUTPUT',
          );
        }
      }
    } catch (err) {
      const errCode = err instanceof AppError ? err.code : 'AI_UPSTREAM_ERROR';
      failureCode = errCode;
      const latencyMs = Date.now() - startedMs;

      // Record failure metadata cleanly in existing conversation if present, never log prompts/content
      if (existingConv && errCode !== 'AI_REQUEST_CANCELLED') {
        await prisma.aiMessage.create({
          data: {
            conversationId: existingConv.id,
            role: 'ASSISTANT',
            mode: input.mode,
            content: 'AI request could not be completed.',
            provider: usedProvider,
            model: usedModel || null,
            inputTokens: totalInTokens,
            outputTokens: totalOutTokens,
            latencyMs,
            status: 'ERROR',
            errorCode: errCode,
          },
        }).catch(() => {});
      }

      logger.warn(
        {
          organizationId,
          userId,
          agreementId: context.agreementRecordId,
          conversationId: existingConv?.id ?? null,
          mode: input.mode,
          provider: usedProvider,
          model: usedModel || null,
          latencyMs,
          inputTokens: totalInTokens,
          outputTokens: totalOutTokens,
          status: 'ERROR',
          errorCode: errCode,
        },
        'AI assistance request failed',
      );
      throw err;
    }

    // 8. Persist conversation, messages, daily usage, and optional agreement audit event
    const latencyMs = Date.now() - startedMs;
    const now = this.clock.now();
    const dayKey = getUtcDayKey(now);
    const derivedTitle = sanitizeTitleText(
      input.prompt ||
        input.clauseTitle ||
        context.agreementTitle ||
        `${input.mode.replace('-', ' ')} session`,
      80,
    );
    const storedUserContent = stripHtmlToText(combinedRawUser).slice(0, 8000);
    const assistantSummary = deriveSummaryText(input.mode, structuredResult);
    const isBlocked = Boolean((structuredResult as any).offTopicRefusal);

    const saved = await prisma.$transaction(async (tx) => {
      const conv = existingConv
        ? await tx.aiConversation.update({
            where: { id: existingConv.id },
            data: {
              mode: input.mode,
              agreementId: context.agreementRecordId ?? existingConv.agreementId,
              updatedAt: now,
            },
          })
        : await tx.aiConversation.create({
            data: {
              organizationId,
              userId,
              title: derivedTitle,
              mode: input.mode,
              agreementId: context.agreementRecordId,
              createdAt: now,
              updatedAt: now,
            },
          });

      const userMsg = await tx.aiMessage.create({
        data: {
          conversationId: conv.id,
          role: 'USER',
          mode: input.mode,
          content: storedUserContent,
          status: 'OK',
          createdAt: now,
        },
      });

      const assistantMsg = await tx.aiMessage.create({
        data: {
          conversationId: conv.id,
          role: 'ASSISTANT',
          mode: input.mode,
          content: assistantSummary,
          structuredResult: structuredResult as Prisma.InputJsonValue,
          provider: usedProvider,
          model: usedModel,
          inputTokens: totalInTokens,
          outputTokens: totalOutTokens,
          latencyMs,
          status: isBlocked ? 'BLOCKED' : 'OK',
          errorCode: failureCode,
          createdAt: new Date(now.getTime() + 1),
        },
      });

      await tx.aiUsageDaily.upsert({
        where: {
          uq_ai_usage_daily_org_user_day: {
            organizationId,
            userId,
            day: dayKey,
          },
        },
        update: {
          requestCount: { increment: 1 },
          inputTokens: { increment: totalInTokens },
          outputTokens: { increment: totalOutTokens },
        },
        create: {
          organizationId,
          userId,
          day: dayKey,
          requestCount: 1,
          inputTokens: totalInTokens,
          outputTokens: totalOutTokens,
        },
      });

      return { conversation: conv, userMessage: userMsg, assistantMessage: assistantMsg };
    });

    if (context.agreementRecordId) {
      await auditService.createEvent({
        agreementId: context.agreementRecordId,
        eventType: 'AI_ASSISTANCE_USED',
        actorType: 'USER',
        actorId: userId,
        actorName: userName,
        actorEmail: userEmail,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        payload: {
          mode: input.mode,
          conversationId: saved.conversation.id,
          provider: usedProvider,
          model: usedModel,
        },
      });
    }

    // Metadata-only logging — strictly NO prompt, clause, agreement text, or completion text
    logger.info(
      {
        organizationId,
        userId,
        agreementId: context.agreementRecordId,
        conversationId: saved.conversation.id,
        mode: input.mode,
        provider: usedProvider,
        model: usedModel,
        latencyMs,
        inputTokens: totalInTokens,
        outputTokens: totalOutTokens,
        status: saved.assistantMessage.status,
      },
      'AI assistance completed',
    );

    return {
      conversation: {
        id: saved.conversation.id,
        title: saved.conversation.title,
        mode: saved.conversation.mode,
        agreementId: saved.conversation.agreementId,
        updatedAt: saved.conversation.updatedAt.toISOString(),
      },
      message: {
        id: saved.assistantMessage.id,
        conversationId: saved.conversation.id,
        role: saved.assistantMessage.role,
        mode: saved.assistantMessage.mode,
        content: saved.assistantMessage.content,
        structuredResult: saved.assistantMessage.structuredResult,
        status: saved.assistantMessage.status,
        feedback: saved.assistantMessage.feedback,
        provider: saved.assistantMessage.provider,
        model: saved.assistantMessage.model,
        latencyMs: saved.assistantMessage.latencyMs,
        createdAt: saved.assistantMessage.createdAt.toISOString(),
      },
      checklist: context.checklist,
      disclaimer: AI_LEGAL_DISCLAIMER,
    };
  }

  public async listConversations(
    organizationId: string,
    userId: string,
    opts?: { limit?: number; cursor?: string },
  ) {
    const limit = Math.min(Math.max(opts?.limit ?? 25, 1), 100);
    const rows = await prisma.aiConversation.findMany({
      where: { organizationId, userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts?.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
      include: {
        agreement: { select: { id: true, title: true, referenceNumber: true } },
        _count: { select: { messages: true } },
      },
    });

    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map((c) => ({
      id: c.id,
      title: c.title,
      mode: c.mode,
      agreementId: c.agreementId,
      agreement: c.agreement,
      messageCount: c._count.messages,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));

    return {
      items,
      hasMore,
      nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    };
  }

  public async getConversation(organizationId: string, userId: string, conversationId: string) {
    const conv = await prisma.aiConversation.findFirst({
      where: { id: conversationId, organizationId, userId },
      include: {
        agreement: { select: { id: true, title: true, referenceNumber: true, status: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            role: true,
            mode: true,
            content: true,
            structuredResult: true,
            status: true,
            errorCode: true,
            feedback: true,
            provider: true,
            model: true,
            latencyMs: true,
            createdAt: true,
          },
        },
      },
    });

    if (!conv) {
      throw new NotFoundError('AI conversation not found.');
    }

    return {
      id: conv.id,
      title: conv.title,
      mode: conv.mode,
      agreementId: conv.agreementId,
      agreement: conv.agreement,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      messages: conv.messages.map((m) => ({
        ...m,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  public async renameConversation(
    organizationId: string,
    userId: string,
    conversationId: string,
    title: string,
  ) {
    const existing = await prisma.aiConversation.findFirst({
      where: { id: conversationId, organizationId, userId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError('AI conversation not found.');
    }

    const updated = await prisma.aiConversation.update({
      where: { id: existing.id },
      data: { title: sanitizeTitleText(title, 120) },
    });

    return {
      id: updated.id,
      title: updated.title,
      mode: updated.mode,
      agreementId: updated.agreementId,
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  public async deleteConversation(organizationId: string, userId: string, conversationId: string) {
    const existing = await prisma.aiConversation.findFirst({
      where: { id: conversationId, organizationId, userId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError('AI conversation not found.');
    }

    // Hard delete cascades to child ai_messages immediately via ON DELETE CASCADE
    await prisma.aiConversation.delete({
      where: { id: existing.id },
    });

    logger.info({ organizationId, userId, conversationId }, 'AI conversation hard-deleted');
    return { deleted: true, id: conversationId };
  }

  public async recordMessageFeedback(
    organizationId: string,
    userId: string,
    messageId: string,
    feedback: 'UP' | 'DOWN' | null,
  ) {
    const msg = await prisma.aiMessage.findFirst({
      where: {
        id: messageId,
        conversation: { organizationId, userId },
      },
      select: { id: true, role: true },
    });

    if (!msg) {
      throw new NotFoundError('AI message not found.');
    }

    const updated = await prisma.aiMessage.update({
      where: { id: msg.id },
      data: { feedback },
      select: { id: true, feedback: true },
    });

    return updated;
  }
}

export const aiService = new AiService();

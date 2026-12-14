import { GoogleGenAI } from '@google/genai';
import { AppError } from '../../errors/app-error.js';
import { env } from '../../config/env.js';

export interface AiChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AiGenerateRequest {
  system: string;
  messages: AiChatTurn[];
  jsonSchema?: Record<string, unknown>;
  maxOutputTokens: number;
  temperature: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface AiTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AiGenerateResponse {
  text: string;
  usage: AiTokenUsage;
  model: string;
  provider: string;
}

export interface AIProvider {
  readonly name: string;
  generate(req: AiGenerateRequest): Promise<AiGenerateResponse>;
}

export class AiProviderError extends AppError {
  public readonly retryable: boolean;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    retryable: boolean,
    retryAfterSeconds?: number,
  ) {
    super(message, statusCode, code, undefined, retryAfterSeconds);
    this.retryable = retryable;
  }
}

function sanitizeProviderErrorMessage(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
} {
  if (err instanceof AiProviderError) {
    return {
      status: err.statusCode,
      code: err.code,
      message: err.message,
      retryable: err.retryable,
    };
  }

  const anyErr = err as any;
  const rawName = String(anyErr?.name || '');
  const rawStatus = Number(anyErr?.status || anyErr?.statusCode || anyErr?.response?.status || 0);
  const rawMsg = String(anyErr?.message || '').toLowerCase();

  if (rawName === 'AbortError' || rawMsg.includes('abort') || rawMsg.includes('timed out')) {
    return {
      status: 504,
      code: 'AI_TIMEOUT',
      message: 'The AI service took too long to respond. Please try again.',
      retryable: true,
    };
  }

  if (rawStatus === 429 || rawMsg.includes('rate limit') || rawMsg.includes('quota')) {
    return {
      status: 503,
      code: 'AI_UPSTREAM_RATE_LIMITED',
      message: 'The AI service is temporarily busy. Please try again shortly.',
      retryable: true,
    };
  }

  if (rawStatus >= 500 || rawMsg.includes('econnreset') || rawMsg.includes('etimedout') || rawMsg.includes('fetch failed')) {
    return {
      status: 502,
      code: 'AI_UPSTREAM_UNAVAILABLE',
      message: 'The AI service is temporarily unavailable. Please try again shortly.',
      retryable: true,
    };
  }

  return {
    status: 502,
    code: 'AI_UPSTREAM_ERROR',
    message: 'Unable to complete AI request right now. Please try again.',
    retryable: false,
  };
}

/**
 * Links an external AbortSignal and a hard timeout into one AbortController.
 */
function createLinkedAbortController(timeoutMs: number, externalSignal?: AbortSignal): {
  controller: AbortController;
  didTimeout: () => boolean;
  wasExternallyAborted: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;
  let externallyAborted = Boolean(externalSignal?.aborted);

  if (externalSignal?.aborted) {
    controller.abort(externalSignal.reason);
  }

  const onExternalAbort = () => {
    externallyAborted = true;
    controller.abort(externalSignal?.reason);
  };

  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('AI_TIMEOUT'));
  }, timeoutMs);

  return {
    controller,
    didTimeout: () => timedOut,
    wasExternallyAborted: () => externallyAborted,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

/**
 * Production Gemini provider using the official `@google/genai` SDK.
 * Text/JSON generation only — no tools, function calling, URL fetch, or DB bindings.
 */
export class GeminiProvider implements AIProvider {
  public readonly name = 'gemini';
  private readonly client: GoogleGenAI | null;
  private readonly model: string;

  constructor(options?: { apiKey?: string; model?: string }) {
    const apiKey = (options?.apiKey ?? env.AI_API_KEY ?? '').trim();
    const model = (options?.model ?? env.AI_MODEL ?? '').trim();
    this.model = model;
    this.client = apiKey ? new GoogleGenAI({ apiKey }) : null;
  }

  public async generate(req: AiGenerateRequest): Promise<AiGenerateResponse> {
    if (!this.client || !this.model) {
      throw new AiProviderError(
        'AI assistant is not configured on the server.',
        503,
        'AI_NOT_CONFIGURED',
        false,
      );
    }

    const linked = createLinkedAbortController(req.timeoutMs, req.signal);
    try {
      const contents = req.messages.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      }));

      const response = await this.client.models.generateContent({
        model: this.model,
        contents,
        config: {
          systemInstruction: req.system,
          responseMimeType: 'application/json',
          responseSchema: req.jsonSchema as any,
          maxOutputTokens: req.maxOutputTokens,
          temperature: req.temperature,
          abortSignal: linked.controller.signal,
        },
      });

      const text = (response.text || '').trim();
      if (!text) {
        throw new AiProviderError('AI service returned an empty response.', 502, 'AI_BAD_OUTPUT', false);
      }

      const usageMeta = response.usageMetadata;
      return {
        text,
        usage: {
          inputTokens: Number(usageMeta?.promptTokenCount || 0),
          outputTokens: Number(usageMeta?.candidatesTokenCount || 0),
        },
        model: response.modelVersion || this.model,
        provider: this.name,
      };
    } catch (err) {
      if (linked.wasExternallyAborted()) {
        throw new AiProviderError('AI request cancelled by client.', 499, 'AI_REQUEST_CANCELLED', false);
      }
      if (linked.didTimeout()) {
        throw new AiProviderError(
          'The AI service took too long to respond. Please try again.',
          504,
          'AI_TIMEOUT',
          true,
        );
      }
      const mapped = sanitizeProviderErrorMessage(err);
      throw new AiProviderError(mapped.message, mapped.status, mapped.code, mapped.retryable);
    } finally {
      linked.cleanup();
    }
  }
}

export type FakeProviderBehavior =
  | { type: 'response'; text: string; inputTokens?: number; outputTokens?: number; delayMs?: number }
  | { type: 'error'; statusCode: number; code: string; message: string; retryable: boolean; delayMs?: number };

/**
 * Deterministic in-process provider for tests and offline `AI_PROVIDER=fake` dev mode.
 * Records every request so tests can assert prompt framing, delimiter isolation, and redaction.
 */
export class FakeProvider implements AIProvider {
  public readonly name = 'fake';
  public readonly model: string;
  public readonly capturedRequests: AiGenerateRequest[] = [];
  private scriptedQueue: FakeProviderBehavior[] = [];

  constructor(model?: string) {
    this.model = (model ?? env.AI_MODEL ?? '').trim() || 'fake-agreement-model';
  }

  public queueBehavior(...behaviors: FakeProviderBehavior[]): void {
    this.scriptedQueue.push(...behaviors);
  }

  public reset(): void {
    this.capturedRequests.length = 0;
    this.scriptedQueue.length = 0;
  }

  public async generate(req: AiGenerateRequest): Promise<AiGenerateResponse> {
    this.capturedRequests.push(req);

    if (req.signal?.aborted) {
      throw new AiProviderError('AI request cancelled by client.', 499, 'AI_REQUEST_CANCELLED', false);
    }

    const next = this.scriptedQueue.shift();
    if (next) {
      if (next.delayMs && next.delayMs > 0) {
        await new Promise<void>((resolve, reject) => {
          const onAbort = () => {
            clearTimeout(delayTimer);
            clearTimeout(timeoutTimer);
            reject(new AiProviderError('AI request cancelled by client.', 499, 'AI_REQUEST_CANCELLED', false));
          };
          req.signal?.addEventListener('abort', onAbort, { once: true });

          const timeoutTimer = setTimeout(() => {
            clearTimeout(delayTimer);
            req.signal?.removeEventListener('abort', onAbort);
            reject(new AiProviderError('The AI service took too long to respond. Please try again.', 504, 'AI_TIMEOUT', true));
          }, req.timeoutMs);

          const delayTimer = setTimeout(() => {
            clearTimeout(timeoutTimer);
            req.signal?.removeEventListener('abort', onAbort);
            resolve();
          }, next.delayMs);
        });
      }

      if (next.type === 'error') {
        throw new AiProviderError(next.message, next.statusCode, next.code, next.retryable);
      }

      return {
        text: next.text,
        usage: {
          inputTokens: next.inputTokens ?? 120,
          outputTokens: next.outputTokens ?? 90,
        },
        model: this.model,
        provider: this.name,
      };
    }

    // Default deterministic JSON synthesis keyed off the system mode prompt
    const sys = req.system;
    const latestUserText = req.messages[req.messages.length - 1]?.text || '';
    const isOffTopic = /\b(recipe|chocolate cake|football score|write python code|weather forecast)\b/i.test(latestUserText);

    if (sys.includes('MODE:draft-clause')) {
      return {
        text: JSON.stringify(
          isOffTopic
            ? {
                mode: 'draft-clause',
                title: 'Request Outside Scope',
                clauseText: 'No clause generated. Please ask for agreement clause wording related to contracts or terms.',
                explanation: 'Agree2Met AI only assists with agreement drafting and review.',
                cautions: ['Off-topic request politely declined.'],
                offTopicRefusal: true,
              }
            : {
                mode: 'draft-clause',
                title: 'Confidentiality & Non-Disclosure',
                clauseText:
                  'Each Receiving Party agrees to keep Confidential Information in strict confidence using at least reasonable care and to use such information solely for evaluating and performing this Agreement.',
                explanation:
                  'Establishes clear confidentiality care obligations and restricts purpose-limited use.',
                cautions: [
                  'Verify survival period aligns with business expectations.',
                  'Specify whether standard public-domain exceptions apply.',
                ],
                offTopicRefusal: false,
              },
        ),
        usage: { inputTokens: 110, outputTokens: 85 },
        model: this.model,
        provider: this.name,
      };
    }

    if (sys.includes('MODE:explain-clause')) {
      return {
        text: JSON.stringify({
          mode: 'explain-clause',
          summary:
            'Based strictly on the supplied clause text, the section sets mutual duties for handling confidential disclosures and limiting internal access.',
          keyObligations: [
            'Protect shared non-public information with reasonable safeguards.',
            'Share disclosed material only with personnel who have a need to know.',
          ],
          potentialAmbiguities: [
            'Check whether the post-termination survival duration is explicitly stated in the supplied text.',
          ],
          groundedInSourceOnly: true,
          offTopicRefusal: isOffTopic,
        }),
        usage: { inputTokens: 95, outputTokens: 78 },
        model: this.model,
        provider: this.name,
      };
    }

    if (sys.includes('MODE:summarize')) {
      return {
        text: JSON.stringify({
          mode: 'summarize',
          executiveSummary:
            'Based on the supplied agreement text, this contract defines commercial obligations, confidentiality rules, payment schedules, and governing dispute terms.',
          keyTerms: [
            { label: 'Scope', value: 'Core obligations and deliverables specified in supplied sections.' },
            { label: 'Confidentiality', value: 'Restricts unauthorized sharing of proprietary materials.' },
          ],
          partiesAndRolesSummary: ['Supplied signer and counterparty roles participate under standard workflow rules.'],
          uncertainties: ['Exact operational SLAs may depend on exhibits not included in the supplied text.'],
          offTopicRefusal: isOffTopic,
        }),
        usage: { inputTokens: 140, outputTokens: 92 },
        model: this.model,
        provider: this.name,
      };
    }

    if (sys.includes('MODE:review-risks')) {
      return {
        text: JSON.stringify({
          mode: 'review-risks',
          overallRiskSummary:
            'Based strictly on the provided clauses, core obligations are outlined while several standard protections warrant human legal review.',
          risks: [
            {
              severity: 'MEDIUM',
              clauseRef: 'Section 1.0 / General',
              title: 'Scope & Ambiguity Check',
              description: 'Confirm ambiguous definitions or uncapped obligations in the supplied text match commercial intent.',
              suggestedRevision: 'Add clear written acceptance criteria and explicit liability boundaries.',
            },
          ],
          missingSectionNotes: [
            {
              key: 'checklist_review',
              label: 'Checklist Gap Guidance',
              rationale: 'Adding any missing standard sections reduces interpretation disputes.',
              suggestedDraft:
                'This Agreement may only be amended in writing signed by authorized representatives of each Party.',
            },
          ],
          offTopicRefusal: isOffTopic,
        }),
        usage: { inputTokens: 160, outputTokens: 115 },
        model: this.model,
        provider: this.name,
      };
    }

    return {
      text: JSON.stringify(
        isOffTopic
          ? {
              mode: 'chat',
              reply:
                'I am Agree2Met AI and can only assist with agreement drafting, clause explanations, summaries, and risk checklists—not general off-topic requests.',
              suggestedClauseDraft: null,
              followUpQuestions: ['Would you like help reviewing a clause or drafting agreement language instead?'],
              offTopicRefusal: true,
            }
          : {
              mode: 'chat',
              reply:
                'Based on your request and any supplied agreement context, I recommend ensuring clear notice periods, mutual confidentiality definitions, and plain-language deliverables before sending for signature.',
              suggestedClauseDraft: {
                title: 'Written Notices',
                clauseText:
                  'All formal notices under this Agreement shall be delivered in writing to the designated party contacts recorded for this Agreement.',
              },
              followUpQuestions: ['Would you like to run a full risk review against your category checklist?'],
              offTopicRefusal: false,
            },
      ),
      usage: { inputTokens: 100, outputTokens: 80 },
      model: this.model,
      provider: this.name,
    };
  }
}

export class DisabledAiProvider implements AIProvider {
  public readonly name = 'off';

  public async generate(): Promise<AiGenerateResponse> {
    throw new AiProviderError(
      'AI assistant is not configured on this server (AI_PROVIDER=off).',
      503,
      'AI_NOT_CONFIGURED',
      false,
    );
  }
}

export function createConfiguredProvider(): AIProvider {
  if (env.AI_PROVIDER === 'off') {
    return new DisabledAiProvider();
  }
  if (env.AI_PROVIDER === 'fake') {
    return new FakeProvider();
  }
  return new GeminiProvider({ apiKey: env.AI_API_KEY, model: env.AI_MODEL });
}

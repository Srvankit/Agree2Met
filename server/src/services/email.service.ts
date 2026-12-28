import { createHash } from 'node:crypto';
import nodemailer, { Transporter, SentMessageInfo } from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { escapeHtml } from '../utils/html.js';

export const APPROVED_BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

export function isApprovedBrevoApiUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'api.brevo.com' &&
      (parsed.port === '' || parsed.port === '443') &&
      parsed.pathname === '/v3/smtp/email' &&
      parsed.username === '' &&
      parsed.password === '' &&
      parsed.search === '' &&
      parsed.hash === ''
    );
  } catch {
    return false;
  }
}

export type EmailProviderName = 'smtp' | 'brevo';

export type EmailErrorCode =
  | 'EMAIL_CONFIG_ERROR'
  | 'EMAIL_INVALID_ADDRESS'
  | 'EMAIL_INVALID_REQUEST'
  | 'EMAIL_DUPLICATE_SUPPRESSED'
  | 'EMAIL_AUTH_FAILED'
  | 'EMAIL_FORBIDDEN'
  | 'EMAIL_RATE_LIMITED'
  | 'EMAIL_PROVIDER_ERROR'
  | 'EMAIL_TIMEOUT'
  | 'EMAIL_NETWORK_ERROR'
  | 'EMAIL_REDIRECT_BLOCKED';

export interface EmailHealthStatus {
  healthy: boolean;
  provider: EmailProviderName;
  checkMode: 'live_probe' | 'config_only';
  connectivityVerified: boolean;
}

export class EmailProviderError extends Error {
  public readonly code: EmailErrorCode;
  public readonly provider: EmailProviderName;
  public readonly statusCode?: number;
  public readonly retryable: boolean;

  constructor(params: {
    message: string;
    code: EmailErrorCode;
    provider: EmailProviderName;
    statusCode?: number;
    retryable: boolean;
  }) {
    super(params.message);
    this.name = 'EmailProviderError';
    this.code = params.code;
    this.provider = params.provider;
    this.statusCode = params.statusCode;
    this.retryable = params.retryable;
  }
}

export interface EmailAddress {
  email: string;
  name?: string;
}

export interface EmailOptions {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  deliveryId?: string;
  requestId?: string;
}

export interface EmailServiceConfig {
  provider: EmailProviderName;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
    rejectUnauthorized: boolean;
  };
  brevo: {
    apiKey: string;
    apiUrl: string;
    timeoutMs: number;
    from: string;
  };
}

type FetchFn = typeof globalThis.fetch;

const SIMPLE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function stripHeaderCrlf(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function parseEmailAddress(raw: string, provider: EmailProviderName = 'brevo'): EmailAddress {
  const cleaned = stripHeaderCrlf(raw);
  const openIdx = cleaned.indexOf('<');
  const closeIdx = cleaned.lastIndexOf('>');

  if (openIdx !== -1 && closeIdx > openIdx) {
    const email = cleaned.slice(openIdx + 1, closeIdx).trim();
    const rawName = cleaned.slice(0, openIdx).trim().replace(/^"(.*)"$/, '$1').trim();
    if (!SIMPLE_EMAIL_RE.test(email)) {
      throw new EmailProviderError({
        message: 'Invalid email address format.',
        code: 'EMAIL_INVALID_ADDRESS',
        provider,
        retryable: false,
      });
    }
    return rawName ? { email, name: rawName } : { email };
  }

  if (!SIMPLE_EMAIL_RE.test(cleaned)) {
    throw new EmailProviderError({
      message: 'Invalid email address format.',
      code: 'EMAIL_INVALID_ADDRESS',
      provider,
      retryable: false,
    });
  }
  return { email: cleaned };
}

export function sanitizeProviderDiagnostic(raw: string, secretToRedact?: string): string {
  let text = String(raw || '').slice(0, 400);
  if (secretToRedact && secretToRedact.trim().length > 0) {
    text = text.split(secretToRedact.trim()).join('[REDACTED]');
  }
  text = text
    .replace(/xkeysib-[A-Za-z0-9_-]+/gi, '[REDACTED]')
    .replace(/https?:\/\/\S+/gi, '[URL_REDACTED]')
    .replace(/(token|key|secret|password)=[^\s&"']+/gi, '$1=[REDACTED]')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  return text.slice(0, 200);
}

export function deriveBrevoIdempotencyUuid(deliveryId: string): string {
  const hash = createHash('sha256')
    .update(`agree2met:brevo:${deliveryId.trim()}`)
    .digest();
  // RFC 4122 deterministic v5-style UUID (version nibble 5, variant 10xx)
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function classifyBrevoHttpError(
  status: number,
  detail: string,
  secretToRedact?: string,
  options?: { hasIdempotencyKey?: boolean },
): EmailProviderError {
  const safeDetail = sanitizeProviderDiagnostic(detail, secretToRedact);
  const suffix = safeDetail ? `: ${safeDetail}` : '';

  if (
    status === 400 &&
    options?.hasIdempotencyKey &&
    detail.toLowerCase().includes('duplicate_parameter')
  ) {
    return new EmailProviderError({
      message: `Brevo suppressed duplicate request (HTTP 400 duplicate_parameter)${suffix}`,
      code: 'EMAIL_DUPLICATE_SUPPRESSED',
      provider: 'brevo',
      statusCode: 400,
      retryable: false,
    });
  }

  if (status === 401) {
    return new EmailProviderError({
      message: `Brevo authentication failed (HTTP 401)${suffix}`,
      code: 'EMAIL_AUTH_FAILED',
      provider: 'brevo',
      statusCode: 401,
      retryable: false,
    });
  }
  if (status === 403) {
    return new EmailProviderError({
      message: `Brevo request forbidden (HTTP 403)${suffix}`,
      code: 'EMAIL_FORBIDDEN',
      provider: 'brevo',
      statusCode: 403,
      retryable: false,
    });
  }
  if (status === 429) {
    return new EmailProviderError({
      message: `Brevo rate limit exceeded (HTTP 429)${suffix}`,
      code: 'EMAIL_RATE_LIMITED',
      provider: 'brevo',
      statusCode: 429,
      retryable: true,
    });
  }
  if (status >= 300 && status < 400) {
    return new EmailProviderError({
      message: `Brevo redirect blocked (HTTP ${status})`,
      code: 'EMAIL_REDIRECT_BLOCKED',
      provider: 'brevo',
      statusCode: status,
      retryable: false,
    });
  }
  if (status >= 400 && status < 500) {
    return new EmailProviderError({
      message: `Brevo rejected request (HTTP ${status})${suffix}`,
      code: 'EMAIL_INVALID_REQUEST',
      provider: 'brevo',
      statusCode: status,
      retryable: false,
    });
  }
  return new EmailProviderError({
    message: `Brevo provider error (HTTP ${status})${suffix}`,
    code: 'EMAIL_PROVIDER_ERROR',
    provider: 'brevo',
    statusCode: status,
    retryable: true,
  });
}

function buildDefaultConfig(): EmailServiceConfig {
  return {
    provider: env.EMAIL_PROVIDER,
    smtp: {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      from: env.SMTP_FROM,
      rejectUnauthorized: env.NODE_ENV === 'production',
    },
    brevo: {
      apiKey: env.BREVO_API_KEY,
      apiUrl: env.BREVO_API_URL,
      timeoutMs: env.BREVO_TIMEOUT_MS,
      from: env.SMTP_FROM,
    },
  };
}

export class EmailService {
  private readonly config: EmailServiceConfig;
  private readonly fetchImpl: FetchFn;
  private transporter: Transporter | null = null;

  constructor(config: EmailServiceConfig = buildDefaultConfig(), fetchImpl: FetchFn = globalThis.fetch) {
    this.config = config;
    this.fetchImpl = fetchImpl;

    if (this.config.provider === 'smtp') {
      this.transporter = nodemailer.createTransport({
        host: this.config.smtp.host,
        port: this.config.smtp.port,
        secure: this.config.smtp.secure,
        auth:
          this.config.smtp.user && this.config.smtp.pass
            ? {
                user: this.config.smtp.user,
                pass: this.config.smtp.pass,
              }
            : undefined,
        tls: {
          rejectUnauthorized: this.config.smtp.rejectUnauthorized,
        },
      });
    }
  }

  public getProvider(): EmailProviderName {
    return this.config.provider;
  }

  public async sendEmail(options: EmailOptions): Promise<SentMessageInfo> {
    if (this.config.provider === 'brevo') {
      return this.sendViaBrevo(options);
    }
    return this.sendViaSmtp(options);
  }

  private async sendViaSmtp(options: EmailOptions): Promise<SentMessageInfo> {
    if (!this.transporter) {
      throw new EmailProviderError({
        message: 'SMTP transporter is not initialized.',
        code: 'EMAIL_CONFIG_ERROR',
        provider: 'smtp',
        retryable: false,
      });
    }

    const from = stripHeaderCrlf(options.from || this.config.smtp.from);
    const to = Array.isArray(options.to)
      ? options.to.map(stripHeaderCrlf)
      : stripHeaderCrlf(options.to);
    const subject = stripHeaderCrlf(options.subject);
    const recipientCount = Array.isArray(to) ? to.length : 1;

    try {
      const info = await this.transporter.sendMail({
        from,
        to,
        subject,
        html: options.html,
        text: options.text,
      });
      logger.info(
        {
          provider: 'smtp',
          messageId: info.messageId,
          deliveryId: options.deliveryId,
          recipientCount,
        },
        'Email dispatched successfully',
      );
      return info;
    } catch (error) {
      logger.error(
        {
          provider: 'smtp',
          deliveryId: options.deliveryId,
          recipientCount,
          errorMessage: sanitizeProviderDiagnostic(
            error instanceof Error ? error.message : String(error),
          ),
        },
        'Failed to dispatch email',
      );
      throw error;
    }
  }

  private async sendViaBrevo(options: EmailOptions): Promise<SentMessageInfo> {
    const apiKey = (this.config.brevo.apiKey ?? '').trim();
    const apiUrl = (this.config.brevo.apiUrl ?? '').trim();

    if (!apiKey || apiKey.toUpperCase().includes('REPLACE_WITH')) {
      throw new EmailProviderError({
        message: 'Brevo API key is missing or contains a placeholder value.',
        code: 'EMAIL_CONFIG_ERROR',
        provider: 'brevo',
        retryable: false,
      });
    }

    if (!isApprovedBrevoApiUrl(apiUrl)) {
      throw new EmailProviderError({
        message: `BREVO_API_URL must match the approved endpoint (${APPROVED_BREVO_API_URL}).`,
        code: 'EMAIL_CONFIG_ERROR',
        provider: 'brevo',
        retryable: false,
      });
    }

    const sender = parseEmailAddress(options.from || this.config.brevo.from, 'brevo');
    const rawRecipients = Array.isArray(options.to) ? options.to : [options.to];
    if (rawRecipients.length === 0) {
      throw new EmailProviderError({
        message: 'At least one email recipient is required.',
        code: 'EMAIL_INVALID_ADDRESS',
        provider: 'brevo',
        retryable: false,
      });
    }
    const to = rawRecipients.map((addr) => parseEmailAddress(addr, 'brevo'));
    const subject = stripHeaderCrlf(options.subject);

    if (!subject) {
      throw new EmailProviderError({
        message: 'Email subject is required.',
        code: 'EMAIL_INVALID_REQUEST',
        provider: 'brevo',
        retryable: false,
      });
    }

    const payload: Record<string, unknown> = {
      sender,
      to,
      subject,
    };
    if (options.html !== undefined) {
      payload.htmlContent = options.html;
    }
    if (options.text !== undefined) {
      payload.textContent = options.text;
    }
    let hasIdempotencyKey = false;
    if (options.deliveryId && options.deliveryId.trim()) {
      const cleanDeliveryId = stripHeaderCrlf(options.deliveryId);
      payload.headers = {
        'X-Agree2Met-Delivery-Id': cleanDeliveryId,
        idempotencyKey: deriveBrevoIdempotencyUuid(cleanDeliveryId),
      };
      hasIdempotencyKey = true;
    }

    const controller = new AbortController();
    const timeoutMs = this.config.brevo.timeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();

    try {
      const response = await this.fetchImpl(apiUrl, {
        method: 'POST',
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = '';
        try {
          const textBody = await response.text();
          try {
            const parsed = JSON.parse(textBody) as { message?: string; code?: string };
            detail = [parsed.code, parsed.message].filter(Boolean).join(' - ') || textBody;
          } catch {
            detail = textBody;
          }
        } catch {
          detail = '';
        }

        const classified = classifyBrevoHttpError(response.status, detail, apiKey, {
          hasIdempotencyKey,
        });
        logger.error(
          {
            provider: 'brevo',
            code: classified.code,
            statusCode: classified.statusCode,
            retryable: classified.retryable,
            deliveryId: options.deliveryId,
            recipientCount: to.length,
          },
          'Brevo email dispatch rejected',
        );
        throw classified;
      }

      let messageId = '';
      try {
        const data = (await response.json()) as { messageId?: string };
        if (typeof data?.messageId === 'string') {
          messageId = data.messageId;
        }
      } catch {
        messageId = '';
      }

      logger.info(
        {
          provider: 'brevo',
          messageId: messageId || undefined,
          deliveryId: options.deliveryId,
          recipientCount: to.length,
        },
        'Email dispatched successfully',
      );

      return {
        messageId,
        accepted: to.map((r) => r.email),
        rejected: [],
        pending: [],
        envelope: {
          from: sender.email,
          to: to.map((r) => r.email),
        },
        response: 'brevo-https-accepted',
      } as SentMessageInfo;
    } catch (error) {
      if (error instanceof EmailProviderError) {
        throw error;
      }

      const rawName = error instanceof Error ? error.name : '';
      const rawMessage = error instanceof Error ? error.message : String(error);
      const lower = rawMessage.toLowerCase();

      let wrapped: EmailProviderError;
      if (rawName === 'AbortError' || lower.includes('aborted') || lower.includes('timeout')) {
        wrapped = new EmailProviderError({
          message: `Brevo request timed out after ${timeoutMs}ms`,
          code: 'EMAIL_TIMEOUT',
          provider: 'brevo',
          retryable: true,
        });
      } else if (lower.includes('redirect')) {
        wrapped = new EmailProviderError({
          message: 'Brevo request redirect was blocked for security.',
          code: 'EMAIL_REDIRECT_BLOCKED',
          provider: 'brevo',
          retryable: false,
        });
      } else {
        wrapped = new EmailProviderError({
          message: `Brevo network request failed: ${sanitizeProviderDiagnostic(rawMessage, apiKey)}`,
          code: 'EMAIL_NETWORK_ERROR',
          provider: 'brevo',
          retryable: true,
        });
      }

      logger.error(
        {
          provider: 'brevo',
          code: wrapped.code,
          retryable: wrapped.retryable,
          deliveryId: options.deliveryId,
          recipientCount: to.length,
        },
        'Failed to dispatch email via Brevo',
      );
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }
  }

  public getBaseHtmlTemplate(title: string, bodyContent: string): string {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1e293b; background-color: #f8fafc; margin: 0; padding: 24px; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
    .header { border-bottom: 2px solid #3b82f6; padding-bottom: 16px; margin-bottom: 24px; }
    .header h1 { font-size: 20px; color: #0f172a; margin: 0; }
    .content { font-size: 15px; }
    .footer { margin-top: 32px; border-top: 1px solid #e2e8f0; padding-top: 16px; font-size: 12px; color: #64748b; }
    .button { display: inline-block; background-color: #2563eb; color: #ffffff !important; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 500; margin: 16px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Agree2Met Platform Notification</h1>
    </div>
    <div class="content">
      ${bodyContent}
    </div>
    <div class="footer">
      <p>This is an automated notification from Agree2Met Digital Agreement Management platform.</p>
      <p>Legal Notice: Standard electronic communication. Review requirements with qualified legal counsel.</p>
    </div>
  </div>
</body>
</html>
    `.trim();
  }

  public async getEmailHealthStatus(): Promise<EmailHealthStatus> {
    if (this.config.provider === 'brevo') {
      const apiKey = (this.config.brevo.apiKey ?? '').trim();
      const apiUrl = (this.config.brevo.apiUrl ?? '').trim();
      let configValid = true;
      if (!apiKey || apiKey.toUpperCase().includes('REPLACE_WITH')) {
        configValid = false;
      } else if (!isApprovedBrevoApiUrl(apiUrl)) {
        configValid = false;
      } else {
        try {
          parseEmailAddress(this.config.brevo.from, 'brevo');
        } catch {
          configValid = false;
        }
      }
      return {
        healthy: configValid,
        provider: 'brevo',
        checkMode: 'config_only',
        connectivityVerified: false,
      };
    }

    if (!this.transporter) {
      return {
        healthy: false,
        provider: 'smtp',
        checkMode: 'live_probe',
        connectivityVerified: false,
      };
    }
    try {
      await this.transporter.verify();
      return {
        healthy: true,
        provider: 'smtp',
        checkMode: 'live_probe',
        connectivityVerified: true,
      };
    } catch (error) {
      logger.error(
        {
          provider: 'smtp',
          errorMessage: sanitizeProviderDiagnostic(
            error instanceof Error ? error.message : String(error),
          ),
        },
        'SMTP health check verification failed',
      );
      return {
        healthy: false,
        provider: 'smtp',
        checkMode: 'live_probe',
        connectivityVerified: false,
      };
    }
  }

  public async checkEmailHealth(): Promise<boolean> {
    const status = await this.getEmailHealthStatus();
    return status.healthy;
  }

  public async checkSmtpHealth(): Promise<boolean> {
    return this.checkEmailHealth();
  }
}

export const emailService = new EmailService();

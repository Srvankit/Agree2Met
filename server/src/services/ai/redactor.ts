export interface RedactionCounts {
  emails: number;
  phones: number;
  govtIds: number;
}

export interface RedactionResult {
  redactedText: string;
  counts: RedactionCounts;
}

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Matches common international / North American phone formats without corrupting short money/section numbers like 1.0 or 100.00
const PHONE_REGEX =
  /(?:(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\b\d{3}[\s.-])\d{3}[\s.-]\d{4}\b|\+\d{1,3}[\s.-]\d{2,5}[\s.-]\d{4,8}\b)/g;

// Matches US SSN (XXX-XX-XXXX), EIN (XX-XXXXXXX), labeled Passport / Driver License / National ID / Aadhaar numbers
const SSN_REGEX = /\b\d{3}-\d{2}-\d{4}\b/g;
const LABELED_GOV_ID_REGEX =
  /\b(?:SSN|Social Security(?: Number)?|Passport(?:\s*(?:No\.?|Number|#))?|Driver'?s?\s*Licen[sc]e(?:\s*(?:No\.?|Number|#))?|National\s*ID(?:\s*(?:No\.?|Number|#))?|Tax\s*ID(?:\s*(?:No\.?|Number|#))?|TIN|EIN|Aadhaar)\s*[:#-]?\s*[A-Z0-9-]{5,20}\b/gi;

export function stripHtmlToText(input: string): string {
  if (!input) return '';
  return input
    .replace(/<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function sanitizeTitleText(input: string, maxLen = 80): string {
  const plain = stripHtmlToText(input || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return 'Agreement AI Session';
  return plain.length > maxLen ? `${plain.slice(0, maxLen - 3).trim()}...` : plain;
}

/**
 * Strips emails, phone numbers, and government ID patterns before text leaves Agree2Met for an AI provider.
 */
export function redactText(raw: string): RedactionResult {
  const counts: RedactionCounts = { emails: 0, phones: 0, govtIds: 0 };
  if (!raw) {
    return { redactedText: '', counts };
  }

  let text = stripHtmlToText(raw);

  text = text.replace(LABELED_GOV_ID_REGEX, () => {
    counts.govtIds += 1;
    return '[REDACTED_GOV_ID]';
  });

  text = text.replace(SSN_REGEX, () => {
    counts.govtIds += 1;
    return '[REDACTED_GOV_ID]';
  });

  text = text.replace(EMAIL_REGEX, () => {
    counts.emails += 1;
    return '[REDACTED_EMAIL]';
  });

  text = text.replace(PHONE_REGEX, () => {
    counts.phones += 1;
    return '[REDACTED_PHONE]';
  });

  return { redactedText: text, counts };
}

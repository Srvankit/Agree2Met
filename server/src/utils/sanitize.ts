/**
 * Agree2Met — HTML & Text Sanitization Utility
 *
 * Protects legal clauses and user descriptions against XSS attacks while
 * preserving safe formatting elements (paragraphs, bold, italic, headings, lists).
 * Uses linear-time scanning for block tags to prevent ReDoS backtracking.
 */

const BLOCK_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'applet'];

const SELF_CONTAINED_PATTERNS = [
  /<link\b[^>]*>/gi,
  /<meta\b[^>]*>/gi,
  /\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, // onmouseover, onclick, onload, etc.
  /javascript\s*:[^"'>]*/gi,
  /data\s*:[^"'>]*/gi,
  /vbscript\s*:[^"'>]*/gi,
];

export function stripTagWithBodyLinear(html: string, tag: string): string {
  const openToken = `<${tag}`;
  const closeToken = `</${tag}`;
  let cursor = 0;
  let result = '';
  const lower = html.toLowerCase();
  let noMoreCloseTags = false;

  while (cursor < html.length) {
    const startIdx = lower.indexOf(openToken, cursor);
    if (startIdx === -1) {
      result += html.slice(cursor);
      break;
    }
    const nextChar = lower[startIdx + openToken.length] ?? '';
    if (nextChar !== '' && !/[\s>/]/.test(nextChar)) {
      result += html.slice(cursor, startIdx + openToken.length);
      cursor = startIdx + openToken.length;
      continue;
    }

    result += html.slice(cursor, startIdx);
    const openEndIdx = lower.indexOf('>', startIdx + openToken.length);
    if (openEndIdx === -1) {
      break;
    }
    if (noMoreCloseTags) {
      cursor = openEndIdx + 1;
      continue;
    }
    const closeIdx = lower.indexOf(closeToken, openEndIdx + 1);
    if (closeIdx === -1) {
      // No closing tag anywhere after openEndIdx: skip all future closeToken scans in O(N)
      noMoreCloseTags = true;
      cursor = openEndIdx + 1;
      continue;
    }
    const closeEndIdx = lower.indexOf('>', closeIdx + closeToken.length);
    cursor = closeEndIdx === -1 ? html.length : closeEndIdx + 1;
  }

  return result;
}

/**
 * Strips script tags, active content, and javascript handlers from text/HTML.
 */
export function sanitizeHtml(input: string | null | undefined): string {
  if (!input) return '';

  let sanitized = String(input);

  for (const tag of BLOCK_TAGS) {
    sanitized = stripTagWithBodyLinear(sanitized, tag);
  }

  for (const pattern of SELF_CONTAINED_PATTERNS) {
    sanitized = sanitized.replace(pattern, '');
  }

  // Remove dangerous HTML entities that might hide javascript:
  sanitized = sanitized.replace(/&#x6a;&#x61;&#x76;&#x61;&#x73;&#x63;&#x72;&#x69;&#x70;&#x74;/gi, '');
  sanitized = sanitized.replace(/&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;/gi, '');

  return sanitized.trim();
}

/**
 * Escapes characters for plain-text storage when no HTML is permitted.
 */
export function escapePlainText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .trim();
}

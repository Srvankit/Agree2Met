#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates the API /health/ready response envelope.
 * Accepts both the detailed shape (with data.services) and minimal shape (without data.services)
 * so the check works before and after phase/12c-deploy-ops merges.
 */
export function validateReadinessPayload(payload) {
  if (!isPlainObject(payload)) {
    return { ok: false, reason: 'Payload must be a JSON object.' };
  }

  if (payload.success !== true) {
    return {
      ok: false,
      reason: `Expected success === true, got ${JSON.stringify(payload.success)}.`,
    };
  }

  if (!isPlainObject(payload.data)) {
    return { ok: false, reason: 'Expected payload.data to be an object.' };
  }

  if (payload.data.status !== 'ready') {
    return {
      ok: false,
      reason: `Expected data.status === "ready", got ${JSON.stringify(payload.data.status)}.`,
    };
  }

  if (payload.data.services !== undefined) {
    if (!isPlainObject(payload.data.services)) {
      return { ok: false, reason: 'Expected data.services to be an object when present.' };
    }
    if (payload.data.services.database !== true) {
      return {
        ok: false,
        reason: `Expected data.services.database === true, got ${JSON.stringify(payload.data.services.database)}.`,
      };
    }
    if (payload.data.services.redis !== true) {
      return {
        ok: false,
        reason: `Expected data.services.redis === true, got ${JSON.stringify(payload.data.services.redis)}.`,
      };
    }
  }

  return {
    ok: true,
    shape: payload.data.services !== undefined ? 'detailed' : 'minimal',
  };
}

export function checkReadinessJson(rawText) {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, reason: 'Empty readiness response body.', rawText: String(rawText ?? '') };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      ok: false,
      reason: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      rawText,
    };
  }

  const verdict = validateReadinessPayload(parsed);
  return {
    ...verdict,
    payload: parsed,
    rawText,
  };
}

function formatFailurePayload(result) {
  if (result.payload !== undefined) {
    return JSON.stringify(result.payload, null, 2);
  }
  return result.rawText;
}

function main() {
  const args = process.argv.slice(2);
  let inputPath = '';

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--file' && args[i + 1]) {
      inputPath = args[++i];
    }
  }

  const rawText = inputPath
    ? fs.readFileSync(path.resolve(inputPath), 'utf8')
    : fs.readFileSync(0, 'utf8');

  const result = checkReadinessJson(rawText);
  if (!result.ok) {
    console.error(`[check-readiness] FAIL: ${result.reason}`);
    console.error('[check-readiness] Full response payload:');
    console.error(formatFailurePayload(result));
    process.exit(1);
  }

  console.log(`[check-readiness] PASS (shape=${result.shape}, status=ready)`);
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  main();
}

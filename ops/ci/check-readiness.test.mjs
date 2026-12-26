#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReadinessJson } from './check-readiness.mjs';

const scriptPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-readiness.mjs');

const cases = [
  {
    name: 'detailed (200 ready with database/redis/storage/smtp)',
    expectOk: true,
    raw: JSON.stringify({
      success: true,
      data: {
        status: 'ready',
        version: '1.0.0',
        uptimeSeconds: 18,
        timestamp: '2026-12-16T04:40:00.000Z',
        services: {
          database: true,
          redis: true,
          storage: true,
          smtp: true,
        },
      },
      message: 'Service is ready to receive traffic.',
    }),
  },
  {
    name: 'minimal (200 ready without data.services, post-12c public shape)',
    expectOk: true,
    raw: JSON.stringify({
      success: true,
      data: {
        status: 'ready',
      },
      message: 'Service is ready to receive traffic.',
    }),
  },
  {
    name: 'detailed with redis=false (must fail)',
    expectOk: false,
    raw: JSON.stringify({
      success: true,
      data: {
        status: 'ready',
        services: {
          database: true,
          redis: false,
          storage: true,
          smtp: true,
        },
      },
    }),
  },
  {
    name: 'detailed with database=false (must fail)',
    expectOk: false,
    raw: JSON.stringify({
      success: true,
      data: {
        status: 'ready',
        services: {
          database: false,
          redis: true,
        },
      },
    }),
  },
  {
    name: '503 SERVICE_UNAVAILABLE envelope (must fail)',
    expectOk: false,
    raw: JSON.stringify({
      success: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'One or more critical dependencies are not ready.',
        details: [
          {
            status: 'not_ready',
            services: {
              database: true,
              redis: false,
              storage: true,
              smtp: true,
            },
          },
        ],
      },
      timestamp: '2026-12-16T04:40:00.000Z',
    }),
  },
  {
    name: 'malformed JSON body (must fail)',
    expectOk: false,
    raw: '<html>502 Bad Gateway</html>',
  },
  {
    name: 'malformed empty body (must fail)',
    expectOk: false,
    raw: '   ',
  },
  {
    name: 'malformed legacy flat payload { status: "ok" } (must fail)',
    expectOk: false,
    raw: JSON.stringify({ status: 'ok' }),
  },
  {
    name: 'malformed non-object JSON null (must fail)',
    expectOk: false,
    raw: 'null',
  },
  {
    name: 'malformed services=null (must fail)',
    expectOk: false,
    raw: JSON.stringify({
      success: true,
      data: {
        status: 'ready',
        services: null,
      },
    }),
  },
];

for (const tc of cases) {
  const result = checkReadinessJson(tc.raw);
  assert.equal(
    result.ok,
    tc.expectOk,
    `Case "${tc.name}" expected ok=${tc.expectOk}, got ok=${result.ok} (${result.reason ?? 'no error'})`,
  );
  const label = tc.expectOk ? 'PASS' : 'FAIL (expected)';
  console.log(`[test] ${label}: ${tc.name}${result.reason ? ` -> ${result.reason}` : ''}`);
}

// Also verify CLI stdin/stdout/stderr/exit-code behavior end-to-end
for (const cliCase of [cases[0], cases[1], cases[4], cases[5]]) {
  const proc = spawnSync(process.execPath, [scriptPath], {
    input: cliCase.raw,
    encoding: 'utf8',
  });
  const expectedExit = cliCase.expectOk ? 0 : 1;
  assert.equal(
    proc.status,
    expectedExit,
    `CLI "${cliCase.name}" expected exit ${expectedExit}, got ${proc.status}\nstdout: ${proc.stdout}\nstderr: ${proc.stderr}`,
  );
  if (!cliCase.expectOk) {
    assert.ok(
      proc.stderr.includes('Full response payload:'),
      `CLI failure output should print full payload for "${cliCase.name}", got:\n${proc.stderr}`,
    );
  }
  console.log(`[cli-test] exit=${proc.status} (expected=${expectedExit}): ${cliCase.name}`);
}

console.log(`[check-readiness.test] All ${cases.length} payload cases + 4 CLI runs verified.`);

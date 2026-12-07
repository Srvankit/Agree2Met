/**
 * Orchestrates Section 11D k6 Load Tests (ratelimit, spike, 5m steady, 3m soak),
 * samples API/Worker/Chromium RSS over time, collects pg_stat_statements + EXPLAIN
 * plans after load, and cleans up temporary fixtures.
 * Runs ONLY against the isolated test stack.
 */
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs/promises';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { assertIsolatedTestEnvironment } from '../../src/utils/test-guard.js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.test') });
assertIsolatedTestEnvironment('run-k6-all', {
  NODE_ENV: process.env.NODE_ENV || 'test',
  DATABASE_URL: process.env.DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL,
  REDIS_KEY_PREFIX: process.env.REDIS_KEY_PREFIX,
  STORAGE_BUCKET: process.env.STORAGE_BUCKET,
});

function findNodePidByCmdFragment(fragment: string, fallbackPid: number): number {
  if (process.platform === 'win32') {
    try {
      const out = execSync(
        `powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter \\"Name = 'node.exe'\\" | Where-Object { \\$_.CommandLine -like '*${fragment}*' -and \\$_.CommandLine -notlike '*cli.mjs*' } | Select-Object -First 1).ProcessId"`,
        { encoding: 'utf8' },
      ).trim();
      const first = Number(out.split(/\s+/)[0]);
      if (first > 0) return first;
    } catch {
      // ignore
    }
  }
  return fallbackPid;
}

function getProcessRssMB(pid: number): number {
  if (!pid) return 0;
  try {
    if (process.platform === 'win32') {
      const out = execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`, { encoding: 'utf8' });
      const m = out.match(/"([\d,]+)\s*K"/i);
      if (m) return Math.round(Number(m[1].replace(/,/g, '')) / 1024);
    }
  } catch {
    // ignore
  }
  return 0;
}

function getChildChromeStats(parentPid: number): { count: number; totalRssMB: number } {
  if (process.platform !== 'win32' || !parentPid) return { count: 0, totalRssMB: 0 };
  try {
    const out = execSync(
      `powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter \\"Name = 'chrome.exe' AND ParentProcessId = ${parentPid}\\"; if ($p) { $c = @($p).Count; $mb = [math]::Round((($p | Measure-Object WorkingSetSize -Sum).Sum) / 1MB); Write-Output \\"$c,$mb\\" } else { Write-Output '0,0' }"`,
      { encoding: 'utf8' },
    ).trim();
    const [cStr, mbStr] = out.split(',');
    return { count: Number(cStr) || 0, totalRssMB: Number(mbStr) || 0 };
  } catch {
    return { count: 0, totalRssMB: 0 };
  }
}

async function runK6ContainerAsync(
  opsPerfDir: string,
  mode: string,
  extraEnv: Record<string, string>,
  summaryFilename: string,
): Promise<{ exitCode: number; stdout: string }> {
  const args = [
    'run',
    '--rm',
    '-e',
    `K6_MODE=${mode}`,
    ...Object.entries(extraEnv).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    '-v',
    `${opsPerfDir}:/scripts`,
    'grafana/k6',
    'run',
    `--summary-export=/scripts/${summaryFilename}`,
    '/scripts/k6-mixed.js',
  ];
  return new Promise((resolve) => {
    const child = spawn('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout?.on('data', (d) => (out += d.toString()));
    child.stderr?.on('data', (d) => (out += d.toString()));
    child.on('close', (code) => resolve({ exitCode: code ?? 1, stdout: out }));
  });
}

async function main() {
  const { prisma } = await import('../../src/config/db.js');
  const { storageService } = await import('../../src/services/storage.service.js');
  const repoRoot = path.resolve(process.cwd(), '..');
  const opsPerfDir = path.resolve(repoRoot, 'ops/perf');
  const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');

  console.log('[k6-runner] Pulling/verifying grafana/k6 Docker image...');
  execSync('docker image inspect grafana/k6 >NUL 2>&1 || docker pull grafana/k6', { stdio: 'inherit' });

  console.log('[k6-runner] Building compiled TypeScript server & worker (dist/)...');
  execSync('npm run build', { stdio: 'inherit', shell: true });

  console.log('[k6-runner] Starting isolated API (port 5000) and Worker processes...');
  const apiEnv = {
    ...process.env,
    NODE_ENV: 'test',
    PORT: '5000',
    JWT_ACCESS_EXPIRATION: '1h',
    RATE_LIMIT_MAX: '2000',
    PRISMA_LOG_QUERIES: 'false',
  };
  const apiChild = spawn(process.execPath, ['dist/server.js'], {
    cwd: process.cwd(),
    shell: false,
    stdio: 'ignore',
    env: apiEnv,
  });
  const workerChild = spawn(process.execPath, ['dist/workers/index.js'], {
    cwd: process.cwd(),
    shell: false,
    stdio: 'ignore',
    env: apiEnv,
  });

  const runStartTime = new Date();
  let apiPid = apiChild.pid || 0;
  let workerPid = workerChild.pid || 0;

  try {
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch('http://127.0.0.1:5000/api/v1/health');
        if (res.status === 200) {
          healthy = true;
          break;
        }
      } catch {
        // retry
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!healthy) throw new Error('Isolated API on port 5000 failed health check');
    await new Promise((r) => setTimeout(r, 1000));
    console.log(`[k6-runner] API PID=${apiPid}, Worker PID=${workerPid}`);

    console.log('[k6-runner] Preparing k6 fixtures (8000 signing tokens)...');
    execFileSync(process.execPath, [tsxCli, 'scripts/perf/prepare-k6-fixtures.ts'], {
      cwd: process.cwd(),
      stdio: 'inherit',
      env: { ...apiEnv, K6_SIGN_POOL: '8000' },
    });

    const report: Record<string, any> = {
      timestamp: new Date().toISOString(),
      apiPid,
      workerPid,
    };

    // 1. Rate Limit Verification
    console.log('\n[k6 1/4] Running Rate-Limit ON Verification (2250 requests with X-Test-Rate-Limit: true)...');
    const rl = await runK6ContainerAsync(opsPerfDir, 'ratelimit', { RATELIMIT_ITERATIONS: '2250' }, 'k6-ratelimit.json');
    const rlSummary = JSON.parse(await fs.readFile(path.join(opsPerfDir, 'k6-ratelimit.json'), 'utf8'));
    report.ratelimit = { exitCode: rl.exitCode, metrics: rlSummary.metrics };
    console.log('[k6 1/4] 200s:', rlSummary.metrics.ratelimit_ok_200?.count, '429s:', rlSummary.metrics.rate_limited_429?.count);

    // 2. Spike Test (0 -> 100 VUs in 30s)
    console.log('\n[k6 2/4] Running Spike Test (0 -> 100 VUs in 30s, hold 15s, down 15s)...');
    const sp = await runK6ContainerAsync(opsPerfDir, 'spike', {}, 'k6-spike.json');
    const spSummary = JSON.parse(await fs.readFile(path.join(opsPerfDir, 'k6-spike.json'), 'utf8'));
    report.spike = { exitCode: sp.exitCode, metrics: spSummary.metrics };
    console.log('[k6 2/4] exit=', sp.exitCode, 'read p95=', spSummary.metrics.read_duration?.['p(95)'], 'errRate=', spSummary.metrics.unexpected_errors?.value);

    // Reset pg_stat_statements cleanly right before 5-minute steady run
    await prisma.$executeRawUnsafe('SELECT pg_stat_statements_reset()');

    // 3. Steady Mixed Load (50 VUs for 5m, 70% reads / 30% writes)
    console.log('\n[k6 3/4] Running Steady Mixed Load (50 VUs, 5m = 300s)...');
    const steadySamples: Array<{ tSec: number; apiRssMB: number; workerRssMB: number; pgConns: number }> = [];
    const tSteady0 = Date.now();
    const sampleSteady = async () => {
      try {
        const [{ count }]: any = await prisma.$queryRawUnsafe(
          "SELECT COUNT(*)::int AS count FROM pg_stat_activity WHERE datname = current_database()",
        );
        steadySamples.push({
          tSec: Math.round((Date.now() - tSteady0) / 1000),
          apiRssMB: getProcessRssMB(apiPid),
          workerRssMB: getProcessRssMB(workerPid),
          pgConns: count,
        });
      } catch {
        // ignore transient sample error
      }
    };
    await sampleSteady();
    const steadySampler = setInterval(() => void sampleSteady(), 30_000);

    const st = await runK6ContainerAsync(
      opsPerfDir,
      'steady',
      { STEADY_VUS: '50', STEADY_DURATION: '5m' },
      'k6-steady.json',
    );
    clearInterval(steadySampler);
    await sampleSteady();
    const stSummary = JSON.parse(await fs.readFile(path.join(opsPerfDir, 'k6-steady.json'), 'utf8'));
    report.steady = {
      exitCode: st.exitCode,
      metrics: stSummary.metrics,
      rssSamples: steadySamples,
      stderrTail: st.stdout.slice(-1200),
    };
    console.log('[k6 3/4] exit=', st.exitCode, 'reqs=', stSummary.metrics.http_reqs?.count, 'read p95=', stSummary.metrics.read_duration?.['p(95)'], 'write p95=', stSummary.metrics.write_duration?.['p(95)']);

    // Collect top 10 pg_stat_statements right after 5m steady load
    console.log('\n[DB] Collecting top 10 pg_stat_statements by total_exec_time...');
    const topQueries: any[] = await prisma.$queryRawUnsafe(`
      SELECT
        calls::int AS calls,
        round(total_exec_time::numeric, 2)::float8 AS total_ms,
        round(mean_exec_time::numeric, 2)::float8 AS mean_ms,
        round(max_exec_time::numeric, 2)::float8 AS max_ms,
        rows::int AS rows,
        LEFT(regexp_replace(query, '\\s+', ' ', 'g'), 300) AS query
      FROM pg_stat_statements
      WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
        AND query NOT ILIKE '%pg_stat_statements%'
      ORDER BY total_exec_time DESC
      LIMIT 10
    `);
    report.top10PgStatStatements = topQueries;

    const poolStats: any[] = await prisma.$queryRawUnsafe(`
      SELECT state, COUNT(*)::int AS count
      FROM pg_stat_activity
      WHERE datname = current_database()
      GROUP BY state
    `);
    report.pgPoolAfterSteady = poolStats;

    // 4. Accelerated Soak (3m with API + Worker + Chromium RSS tracking)
    console.log('\n[k6 4/4] Running 3-minute Accelerated Memory Soak (15 VUs, mixed + PDF renders)...');
    const soakSamples: Array<{
      tSec: number;
      apiRssMB: number;
      workerRssMB: number;
      chromeCount: number;
      chromeRssMB: number;
    }> = [];
    const tSoak0 = Date.now();
    const recordSoak = () => {
      const ch = getChildChromeStats(workerPid);
      soakSamples.push({
        tSec: Math.round((Date.now() - tSoak0) / 1000),
        apiRssMB: getProcessRssMB(apiPid),
        workerRssMB: getProcessRssMB(workerPid),
        chromeCount: ch.count,
        chromeRssMB: ch.totalRssMB,
      });
    };
    recordSoak();
    const soakSampler = setInterval(recordSoak, 15_000);

    const sk = await runK6ContainerAsync(opsPerfDir, 'soak', { SOAK_VUS: '15', SOAK_DURATION: '3m' }, 'k6-soak.json');
    clearInterval(soakSampler);
    recordSoak();
    const skSummary = JSON.parse(await fs.readFile(path.join(opsPerfDir, 'k6-soak.json'), 'utf8'));
    report.soak = {
      durationConfigured: '3m',
      exitCode: sk.exitCode,
      metrics: skSummary.metrics,
      rssSamples: soakSamples,
    };

    const outReportPath = path.join(opsPerfDir, 'k6-results.json');
    await fs.writeFile(outReportPath, JSON.stringify(report, null, 2));
    console.log(`\n[k6-runner] Saved consolidated results to ${outReportPath}`);
  } finally {
    // Clean up temporary spawned processes
    for (const pid of [apiChild.pid, workerChild.pid]) {
      if (pid) {
        try {
          if (process.platform === 'win32') {
            execSync(`taskkill /pid ${pid} /f /t`, { stdio: 'ignore' });
          } else {
            process.kill(pid, 'SIGTERM');
          }
        } catch {
          // ignore
        }
      }
    }
    // Clean up temporary K6SIGN agreements, soak PDF docs & fixture secret file
    const perfOrg = await prisma.organization.findFirst({ where: { slug: 'perf-corp' } });
    if (perfOrg) {
      const soakDocs = await prisma.agreementDocument.findMany({
        where: { organizationId: perfOrg.id, createdAt: { gte: runStartTime } },
        select: { id: true, storageKey: true },
        take: 1000,
      });
      for (const d of soakDocs) {
        if (d.storageKey) await storageService.deleteObject(d.storageKey).catch(() => {});
      }
      await prisma.agreementDocument
        .deleteMany({ where: { organizationId: perfOrg.id, createdAt: { gte: runStartTime } } })
        .catch(() => {});
      await prisma.$executeRaw`
        DELETE FROM audit_events WHERE agreement_id IN (
          SELECT id FROM agreements WHERE organization_id = ${perfOrg.id}::uuid AND (reference_number LIKE 'K6SIGN-%' OR title LIKE 'k6 Load%')
        )
      `.catch(() => {});
      await prisma.agreement
        .deleteMany({ where: { organizationId: perfOrg.id, referenceNumber: { startsWith: 'K6SIGN-' } } })
        .catch(() => {});
      await prisma.agreement
        .deleteMany({ where: { organizationId: perfOrg.id, title: { startsWith: 'k6 Load' } } })
        .catch(() => {});
    }
    await fs.unlink(path.join(opsPerfDir, '.k6-fixtures.json')).catch(() => {});
    await prisma.$disconnect();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import viteConfigFn from '../../vite.config';
import {
  isProductionBuildContext,
  resolveDockerHostOptions,
  resolveProductionAppModeGuard,
} from '../lib/vite-security';

describe('Phase 12.0.5 — Production build guard for VITE_ALLOW_DOCKER_HOST & canary isolation', () => {
  const origAllowDocker = process.env['VITE_ALLOW_DOCKER_HOST'];
  const origNodeEnv = process.env['NODE_ENV'];

  const origAppMode = process.env['VITE_APP_MODE'];

  afterEach(() => {
    if (origAllowDocker === undefined) delete process.env['VITE_ALLOW_DOCKER_HOST'];
    else process.env['VITE_ALLOW_DOCKER_HOST'] = origAllowDocker;

    if (origNodeEnv === undefined) delete process.env['NODE_ENV'];
    else process.env['NODE_ENV'] = origNodeEnv;

    if (origAppMode === undefined) delete process.env['VITE_APP_MODE'];
    else process.env['VITE_APP_MODE'] = origAppMode;
  });

  it('disables VITE_ALLOW_DOCKER_HOST whenever command is build or mode/NODE_ENV is production', async () => {
    expect(
      resolveDockerHostOptions({
        command: 'build',
        mode: 'production',
        nodeEnv: 'production',
        allowDockerHostEnv: 'true',
      }),
    ).toEqual({});

    expect(
      resolveDockerHostOptions({
        command: 'build',
        mode: 'development',
        nodeEnv: 'development',
        allowDockerHostEnv: 'true',
      }),
    ).toEqual({});

    expect(
      resolveDockerHostOptions({
        command: 'serve',
        mode: 'production',
        nodeEnv: 'development',
        allowDockerHostEnv: 'true',
      }),
    ).toEqual({});

    expect(isProductionBuildContext({ command: 'build', mode: 'production', nodeEnv: 'production' })).toBe(true);

    // Explicitly invoke vite.config.ts factory with VITE_ALLOW_DOCKER_HOST=true in prod mode
    process.env['VITE_ALLOW_DOCKER_HOST'] = 'true';
    process.env['NODE_ENV'] = 'production';
    const resolvedProd = await (viteConfigFn as any)({ command: 'build', mode: 'production' });
    expect(resolvedProd.server?.allowedHosts).toBeUndefined();
    expect(resolvedProd.preview?.allowedHosts).toBeUndefined();
  });

  it('permits explicit local dev/preview Docker host override only outside production builds', () => {
    expect(
      resolveDockerHostOptions({
        command: 'serve',
        mode: 'development',
        nodeEnv: 'development',
        allowDockerHostEnv: 'true',
      }),
    ).toEqual({
      allowedHosts: ['localhost', '127.0.0.1', 'host.docker.internal'],
    });
  });

  it('keeps broken canary test fixtures completely outside client/src so they cannot enter production bundles', () => {
    const clientSrcDir = path.resolve(process.cwd(), 'src');
    const matches: string[] = [];
    const scanDir = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) scanDir(full);
        else if (/canary/i.test(entry.name) && !/vite-security\.test\.ts$/.test(entry.name)) {
          matches.push(full);
        }
      }
    };
    scanDir(clientSrcDir);
    expect(matches).toEqual([]);
  });

  it('enforces real mode in production builds and fails the build if VITE_APP_MODE=demo', async () => {
    expect(
      resolveProductionAppModeGuard({
        command: 'serve',
        mode: 'development',
        nodeEnv: 'development',
      }),
    ).toBe('demo');

    expect(() =>
      resolveProductionAppModeGuard({
        command: 'build',
        mode: 'production',
        nodeEnv: 'production',
        appModeEnv: 'demo',
      }),
    ).toThrow(/VITE_APP_MODE=demo is forbidden/);

    process.env['VITE_APP_MODE'] = 'demo';
    process.env['NODE_ENV'] = 'production';
    expect(() => (viteConfigFn as any)({ command: 'build', mode: 'production' })).toThrow(
      /VITE_APP_MODE=demo is forbidden/,
    );

    delete process.env['VITE_APP_MODE'];
    const prodConfig = await (viteConfigFn as any)({ command: 'build', mode: 'production' });
    expect(prodConfig.define?.['import.meta.env.VITE_APP_MODE']).toBe(JSON.stringify('real'));
    expect(prodConfig.define?.['import.meta.env.VITE_PUBLIC_DEMO_BUILD']).toBe(JSON.stringify('false'));

    expect(() =>
      resolveProductionAppModeGuard({
        command: 'build',
        mode: 'production',
        nodeEnv: 'production',
        publicDemoBuildEnv: 'true',
      }),
    ).toThrow(/VITE_PUBLIC_DEMO_BUILD/);

    process.env['VITE_PUBLIC_DEMO_BUILD'] = 'true';
    expect(() => (viteConfigFn as any)({ command: 'build', mode: 'production' })).toThrow(
      /VITE_PUBLIC_DEMO_BUILD/,
    );
    delete process.env['VITE_PUBLIC_DEMO_BUILD'];
  });

  it('verifies built production bundle helper rejects mock-store keys and demo mode and passes clean dist', async () => {
    const os = await import('node:os');
    const { scanProdBundleDirectory } = await import(
      /* @vite-ignore */ '../../../ops/verify-client-prod-bundle.mjs'
    );

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agree2met-bundle-scan-'));
    try {
      const cleanDir = path.join(tmpRoot, 'clean');
      fs.mkdirSync(cleanDir, { recursive: true });
      fs.writeFileSync(
        path.join(cleanDir, 'app.js'),
        'const env={VITE_APP_MODE:"real",MODE:"production"};console.log(env);',
      );
      expect(scanProdBundleDirectory(cleanDir)).toEqual({
        distDir: cleanDir,
        scannedFiles: 1,
        sawBakedRealMode: true,
      });

      const badMockKeyDir = path.join(tmpRoot, 'bad-mock');
      fs.mkdirSync(badMockKeyDir, { recursive: true });
      fs.writeFileSync(
        path.join(badMockKeyDir, 'app.js'),
        'const env={VITE_APP_MODE:"real"};const k="agree2met-demo-v4";',
      );
      expect(() => scanProdBundleDirectory(badMockKeyDir)).toThrow(/agree2met-demo-v4/);

      const badDemoDir = path.join(tmpRoot, 'bad-demo');
      fs.mkdirSync(badDemoDir, { recursive: true });
      fs.writeFileSync(
        path.join(badDemoDir, 'app.js'),
        'const env={VITE_APP_MODE:"demo"};',
      );
      expect(() => scanProdBundleDirectory(badDemoDir)).toThrow(/VITE_APP_MODE=demo/);

      // If a real dist build is present on disk, verify it as well
      const builtDist = path.resolve(process.cwd(), 'dist');
      if (fs.existsSync(builtDist)) {
        const res = scanProdBundleDirectory(builtDist);
        expect(res.sawBakedRealMode).toBe(true);
        expect(res.scannedFiles).toBeGreaterThan(0);
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '..', 'dist', 'client');
const ASSETS_DIR = path.join(CLIENT_DIST, 'assets');

const BUDGETS = {
  eagerIndexRawKB: 310,
  eagerIndexBrKB: 95,
  globalCssRawKB: 130,
  globalCssBrKB: 22,
  shellRawKB: 100,
  shellBrKB: 30,
  maxTotalPrecompressedRawKB: 3600,
};

function sizeKB(filePath) {
  return fs.statSync(filePath).size / 1024;
}

function fail(msg, failures) {
  failures.push(msg);
  console.error(`[BUDGET FAIL] ${msg}`);
}

export function checkPerfBudgets(distDir = CLIENT_DIST) {
  const assetsDir = path.join(distDir, 'assets');
  const failures = [];
  if (!fs.existsSync(assetsDir)) {
    throw new Error(`Missing built client assets directory: ${assetsDir}. Run VITE_APP_MODE=real npm --prefix client run build first.`);
  }

  const files = fs.readdirSync(assetsDir);
  const legacyWoff = files.filter((f) => f.endsWith('.woff'));
  if (legacyWoff.length > 0) {
    fail(`Legacy .woff fonts found in dist/assets: ${legacyWoff.join(', ')}`, failures);
  }

  const interFont = files.find((f) => /^inter-latin-wght-normal-.*\.woff2$/i.test(f));
  if (!interFont) {
    fail('Missing primary latin Inter Variable woff2 asset for dynamic preload header.', failures);
  }

  const indexJs = files.find((f) => /^index-.*\.js$/i.test(f) && !f.endsWith('.br') && !f.endsWith('.gz'));
  if (!indexJs) {
    fail('Missing eager index-*.js entry chunk.', failures);
  } else {
    const rawPath = path.join(assetsDir, indexJs);
    const brPath = `${rawPath}.br`;
    const rawKB = sizeKB(rawPath);
    const brKB = fs.existsSync(brPath) ? sizeKB(brPath) : rawKB;
    console.log(`[budget] ${indexJs}: raw=${rawKB.toFixed(1)} kB (<= ${BUDGETS.eagerIndexRawKB}), br=${brKB.toFixed(1)} kB (<= ${BUDGETS.eagerIndexBrKB})`);
    if (rawKB > BUDGETS.eagerIndexRawKB) fail(`Eager index JS raw ${rawKB.toFixed(1)} kB exceeds ${BUDGETS.eagerIndexRawKB} kB`, failures);
    if (brKB > BUDGETS.eagerIndexBrKB) fail(`Eager index JS br ${brKB.toFixed(1)} kB exceeds ${BUDGETS.eagerIndexBrKB} kB`, failures);

    const code = fs.readFileSync(rawPath, 'utf8');
    if (/recharts|ResponsiveContainer/i.test(code)) {
      fail('Eager index JS contains Recharts code (must remain lazy!).', failures);
    }
    if (/pdfjsLib|getDocument\(/i.test(code)) {
      fail('Eager index JS contains PDF.js code (must remain lazy!).', failures);
    }
    if (/CommandPalette|NotificationMenu/i.test(code)) {
      fail('Eager index JS contains AppShell-only modules (must remain lazy!).', failures);
    }
  }

  const shellJs = files.find((f) => /^Shell-.*\.js$/i.test(f) && !f.endsWith('.br') && !f.endsWith('.gz'));
  if (!shellJs) {
    fail('Missing split Shell-*.js chunk (AppShell must be code-split off public routes).', failures);
  } else {
    const rawPath = path.join(assetsDir, shellJs);
    const brPath = `${rawPath}.br`;
    const rawKB = sizeKB(rawPath);
    const brKB = fs.existsSync(brPath) ? sizeKB(brPath) : rawKB;
    console.log(`[budget] ${shellJs}: raw=${rawKB.toFixed(1)} kB (<= ${BUDGETS.shellRawKB}), br=${brKB.toFixed(1)} kB (<= ${BUDGETS.shellBrKB})`);
    if (rawKB > BUDGETS.shellRawKB) fail(`Split Shell JS raw ${rawKB.toFixed(1)} kB exceeds ${BUDGETS.shellRawKB} kB`, failures);
    if (brKB > BUDGETS.shellBrKB) fail(`Split Shell JS br ${brKB.toFixed(1)} kB exceeds ${BUDGETS.shellBrKB} kB`, failures);
  }

  const globalCss = files.find((f) => /^(?:styles|index)-.*\.css$/i.test(f) && !f.endsWith('.br') && !f.endsWith('.gz'));
  if (!globalCss) {
    fail('Missing global styles-*.css / index-*.css asset.', failures);
  } else {
    const rawPath = path.join(assetsDir, globalCss);
    const brPath = `${rawPath}.br`;
    const rawKB = sizeKB(rawPath);
    const brKB = fs.existsSync(brPath) ? sizeKB(brPath) : rawKB;
    console.log(`[budget] ${globalCss}: raw=${rawKB.toFixed(1)} kB (<= ${BUDGETS.globalCssRawKB}), br=${brKB.toFixed(1)} kB (<= ${BUDGETS.globalCssBrKB})`);
    if (rawKB > BUDGETS.globalCssRawKB) fail(`Global CSS raw ${rawKB.toFixed(1)} kB exceeds ${BUDGETS.globalCssRawKB} kB`, failures);
    if (brKB > BUDGETS.globalCssBrKB) fail(`Global CSS br ${brKB.toFixed(1)} kB exceeds ${BUDGETS.globalCssBrKB} kB`, failures);

    const css = fs.readFileSync(rawPath, 'utf8');
    if (/source-serif-4/i.test(css)) {
      fail(`Global ${globalCss} references Source Serif 4 (must remain route-scoped to document view!).`, failures);
    }
  }

  for (const prefix of ['Landing-', 'Auth-', 'Signing-']) {
    const chunk = files.find((f) => f.startsWith(prefix) && f.endsWith('.js'));
    if (!chunk) continue;
    const code = fs.readFileSync(path.join(assetsDir, chunk), 'utf8');
    if (/recharts|pdfjsLib/i.test(code)) {
      fail(`Public route chunk ${chunk} unexpectedly bundles Recharts or PDF.js.`, failures);
    }
  }

  const brCount = files.filter((f) => f.endsWith('.br')).length;
  console.log(`[budget] Precompressed .br sidecars: ${brCount}`);
  if (brCount < 20) {
    fail(`Expected >= 20 precompressed .br sidecars, found ${brCount}.`, failures);
  }

  return failures;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const failures = checkPerfBudgets();
  if (failures.length > 0) {
    console.error(`\nPerformance budget check failed (${failures.length} violation(s)).`);
    process.exit(1);
  }
  console.log('\n[budget] ALL deterministic Wave 4 build & dependency budgets PASSED.');
}

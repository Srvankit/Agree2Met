import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';

const fixtures = JSON.parse(open('/scripts/.k6-fixtures.json'));

const BASE_URL = __ENV.API_URL || 'http://host.docker.internal:5000/api/v1';
const MODE = __ENV.K6_MODE || 'steady';

const readDuration = new Trend('read_duration', true);
const writeDuration = new Trend('write_duration', true);
const signingDuration = new Trend('signing_duration', true);
const errorRate = new Rate('unexpected_errors');
const rateLimited429 = new Counter('rate_limited_429');
const status200 = new Counter('ratelimit_ok_200');
const readStatsTrend = new Trend('ep_read_stats', true);
const readAnalyticsTrend = new Trend('ep_read_analytics', true);
const readSearchTrend = new Trend('ep_read_list_search', true);
const readDetailTrend = new Trend('ep_read_detail', true);
const readNotifsTrend = new Trend('ep_read_notifications', true);
const readUnreadTrend = new Trend('ep_read_unread_count', true);

function buildOptions() {
  if (MODE === 'spike') {
    return {
      stages: [
        { duration: '30s', target: 100 },
        { duration: '15s', target: 100 },
        { duration: '15s', target: 0 },
      ],
      thresholds: {
        read_duration: ['p(95)<300'],
        write_duration: ['p(95)<500'],
        signing_duration: ['p(95)<400'],
        unexpected_errors: ['rate<0.005'],
      },
    };
  }
  if (MODE === 'soak') {
    return {
      vus: Number(__ENV.SOAK_VUS || 15),
      duration: __ENV.SOAK_DURATION || '3m',
      thresholds: {
        read_duration: ['p(95)<300'],
        write_duration: ['p(95)<500'],
        signing_duration: ['p(95)<400'],
        unexpected_errors: ['rate<0.005'],
      },
    };
  }
  if (MODE === 'ratelimit') {
    return {
      scenarios: {
        burst: {
          executor: 'shared-iterations',
          vus: 10,
          iterations: Number(__ENV.RATELIMIT_ITERATIONS || 2250),
          maxDuration: '60s',
        },
      },
    };
  }
  // Default: steady 50 VUs for 5 minutes (70% reads / 30% writes)
  return {
    vus: Number(__ENV.STEADY_VUS || 50),
    duration: __ENV.STEADY_DURATION || '5m',
    thresholds: {
      read_duration: ['p(95)<300'],
      write_duration: ['p(95)<500'],
      signing_duration: ['p(95)<400'],
      unexpected_errors: ['rate<0.005'],
    },
  };
}

export const options = buildOptions();

const authHeaders = {
  Cookie: fixtures.cookieHeader,
  'X-CSRF-Token': fixtures.csrfToken,
  'X-Requested-With': 'XMLHttpRequest',
  'X-Organization-ID': fixtures.orgId,
  'Content-Type': 'application/json',
};

const publicHeaders = {
  'X-Requested-With': 'XMLHttpRequest',
  'Content-Type': 'application/json',
};

let loggedErrs = 0;
function trackOk(res, label, ok) {
  if (!ok && loggedErrs < 5) {
    loggedErrs += 1;
    console.error(`[k6-err] ${label} status=${res.status} body=${String(res.body || '').slice(0, 180)}`);
  }
  errorRate.add(!ok);
}

export default function () {
  if (MODE === 'ratelimit') {
    const r = http.get(`${BASE_URL}/dashboard/stats`, {
      headers: { ...authHeaders, 'X-Test-Rate-Limit': 'true' },
    });
    if (r.status === 429) rateLimited429.add(1);
    if (r.status === 200) status200.add(1);
    check(r, { 'rate-limit active (200 or 429)': (res) => res.status === 200 || res.status === 429 });
    return;
  }

  // During soak, occasionally trigger real PDF generation (Worker + Chromium) alongside mixed API traffic
  if (MODE === 'soak' && Math.random() < 0.03) {
    const pdfRes = http.post(
      `${BASE_URL}/agreements/${fixtures.sampleAgreementId}/documents/pdf`,
      JSON.stringify({}),
      { headers: authHeaders, tags: { group: 'soak_pdf' } },
    );
    const pdfOk = check(pdfRes, { 'soak pdf 202/200': (r) => r.status === 202 || r.status === 200 });
    trackOk(pdfRes, 'soak_pdf', pdfOk);
    sleep(0.2);
    return;
  }

  const roll = Math.random();

  if (roll < 0.70) {
    // 70% Read Endpoints
    const readPick = Math.random();
    let res;
    if (readPick < 0.18) {
      res = http.get(`${BASE_URL}/dashboard/stats`, { headers: authHeaders, tags: { group: 'read_stats' } });
      readStatsTrend.add(res.timings.duration);
    } else if (readPick < 0.34) {
      res = http.get(`${BASE_URL}/analytics/overview`, { headers: authHeaders, tags: { group: 'read_analytics' } });
      readAnalyticsTrend.add(res.timings.duration);
    } else if (readPick < 0.54) {
      res = http.get(
        `${BASE_URL}/agreements?search=QuantumArbitration&status=COMPLETED&sortBy=createdAt&sortOrder=desc&page=1&limit=20`,
        { headers: authHeaders, tags: { group: 'read_list_search' } },
      );
      readSearchTrend.add(res.timings.duration);
    } else if (readPick < 0.72) {
      res = http.get(`${BASE_URL}/agreements/${fixtures.sampleAgreementId}`, {
        headers: authHeaders,
        tags: { group: 'read_detail' },
      });
      readDetailTrend.add(res.timings.duration);
    } else if (readPick < 0.86) {
      res = http.get(`${BASE_URL}/notifications?page=1&limit=20`, {
        headers: authHeaders,
        tags: { group: 'read_notifications' },
      });
      readNotifsTrend.add(res.timings.duration);
    } else {
      res = http.get(`${BASE_URL}/notifications/unread-count`, {
        headers: authHeaders,
        tags: { group: 'read_unread_count' },
      });
      readUnreadTrend.add(res.timings.duration);
    }
    readDuration.add(res.timings.duration);
    const ok = check(res, { 'read 200': (r) => r.status === 200 });
    trackOk(res, 'read', ok);
  } else if (roll < 0.90) {
    // 20% Authenticated Write Lifecycle: Create -> Autosave -> Update -> Cleanup
    const createRes = http.post(
      `${BASE_URL}/agreements`,
      JSON.stringify({
        title: `k6 Load Draft ${__VU}-${__ITER}`,
        categoryId: fixtures.categoryId,
        signingOrder: 'PARALLEL',
        clauses: [{ sectionNumber: '1.0', title: 'Scope', content: '<p>k6 draft clause</p>', displayOrder: 1 }],
        parties: [{ name: 'k6 Party', email: 'k6party@example.test', role: 'SIGNER', signingSequence: 1 }],
      }),
      { headers: authHeaders, tags: { group: 'write_create' } },
    );
    writeDuration.add(createRes.timings.duration);
    const createdOk = check(createRes, { 'create 201': (r) => r.status === 201 });
    trackOk(createRes, 'write_create', createdOk);

    if (createdOk) {
      const agId = createRes.json('data.id');
      const autoRes = http.patch(
        `${BASE_URL}/agreements/${agId}/autosave`,
        JSON.stringify({ title: `k6 Load Autosave ${__VU}-${__ITER}`, expectedRowVersion: 1 }),
        { headers: authHeaders, tags: { group: 'write_autosave' } },
      );
      writeDuration.add(autoRes.timings.duration);
      const autoOk = check(autoRes, { 'autosave 200': (r) => r.status === 200 });
      trackOk(autoRes, 'write_autosave', autoOk);

      const nextVer = autoOk ? autoRes.json('data.rowVersion') || 1 : 1;
      const updRes = http.put(
        `${BASE_URL}/agreements/${agId}`,
        JSON.stringify({
          title: `k6 Load Updated ${__VU}-${__ITER}`,
          expectedRowVersion: nextVer,
          changeSummary: 'k6 load test update',
        }),
        { headers: authHeaders, tags: { group: 'write_update' } },
      );
      writeDuration.add(updRes.timings.duration);
      const updOk = check(updRes, { 'update 200': (r) => r.status === 200 });
      trackOk(updRes, 'write_update', updOk);

      // Soft-delete draft to keep DB clean during soak/steady runs
      http.del(`${BASE_URL}/agreements/${agId}`, null, { headers: authHeaders, tags: { group: 'write_cleanup' } });
    }
  } else {
    // 10% Public Signing Endpoints: unique non-overlapping VU/ITER stride across 8000+ tokens
    const idx = (__ITER * 100 + (__VU - 1)) % fixtures.signingTokens.length;
    const tok = fixtures.signingTokens[idx];

    const openRes = http.post(`${BASE_URL}/signing/open`, JSON.stringify({ token: tok }), {
      headers: publicHeaders,
      tags: { group: 'signing_open' },
    });
    signingDuration.add(openRes.timings.duration);
    const openOk = check(openRes, { 'sign open 200/409': (r) => r.status === 200 || r.status === 409 });
    trackOk(openRes, 'signing_open', openOk);

    if (openRes.status === 200 && !openRes.json('data.hasSigned')) {
      const conRes = http.post(`${BASE_URL}/signing/consent`, JSON.stringify({ token: tok }), {
        headers: publicHeaders,
        tags: { group: 'signing_consent' },
      });
      signingDuration.add(conRes.timings.duration);
      const conOk = check(conRes, { 'sign consent 200/409': (r) => r.status === 200 || r.status === 409 });
      trackOk(conRes, 'signing_consent', conOk);

      const signRes = http.post(
        `${BASE_URL}/signing/sign`,
        JSON.stringify({ token: tok, signatureType: 'TYPED', typedName: `k6 Signer ${__VU}` }),
        { headers: publicHeaders, tags: { group: 'signing_sign' } },
      );
      signingDuration.add(signRes.timings.duration);
      const signOk = check(signRes, { 'sign exec 200/409': (r) => r.status === 200 || r.status === 409 });
      trackOk(signRes, 'signing_sign', signOk);
    }
  }

  sleep(Number(__ENV.THINK_TIME_S || 0.5));
}

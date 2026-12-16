// k6: concurrent library readers. One VU = one reader with its own IP.
// Run through test/load/run.sh, never against production.
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE_URL;
const READERS = Number(__ENV.READERS || 2000);
const BOOKS = Number(__ENV.BOOKS || 1000);
const CACHED = __ENV.MODE === 'cached';
const TERMS = ['komputer', 'pemasaran', 'algoritma', 'jaringan', 'desain', 'computer', 'matematika', 'basis data'];

export const options = {
  insecureSkipTLSVerify: true, // self-signed certificate of the throwaway stack
  discardResponseBodies: true,
  stages: [
    { duration: '1m', target: READERS },
    { duration: '2m', target: READERS },
    { duration: '10s', target: 0 },
  ],
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
  // Always true: listing them makes k6 report each route separately.
  thresholds: Object.fromEntries(['fields', 'catalog', 'detail', 'search'].flatMap((name) => [
    [`http_req_duration{name:${name}}`, ['max>=0']],
    [`http_req_failed{name:${name}}`, ['rate>=0']],
  ])),
};

// Status 0 = no answer: timeout, refused or reset connection.
const failures = Object.fromEntries([0, 429, 500, 502, 503, 504].map((s) => [s, new Counter(`failed_${s}`)]));

const pick = (n) => Math.floor(Math.random() * n);

function get(name, path) {
  // A unique parameter misses the nginx cache, so every request reaches the API.
  const bust = CACHED ? '' : `${path.includes('?') ? '&' : '?'}_=${__VU}-${__ITER}-${name}`;
  const ip = `10.${(__VU >> 16) & 255}.${(__VU >> 8) & 255}.${__VU & 255}`;
  const res = http.get(`${BASE}${path}${bust}`, {
    headers: { 'CF-Connecting-IP': ip, Origin: 'https://edulib.id' },
    tags: { name },
    timeout: '30s',
  });
  failures[res.status]?.add(1);
  check(res, { 'status 200': (r) => r.status === 200 });
}

export default function () {
  get('fields', '/api/fields');
  get('catalog', `/api/contents?limit=20&page=${1 + pick(5)}`);
  sleep(3 + Math.random() * 4);
  if (Math.random() < 0.2) {
    get('search', `/api/search?q=${encodeURIComponent(TERMS[pick(TERMS.length)])}`);
    sleep(2 + Math.random() * 3);
  }
  get('detail', `/api/contents/${1 + pick(BOOKS)}`);
  sleep(5 + Math.random() * 10);
}

export function handleSummary({ metrics }) {
  const ms = (v) => (v === undefined ? '-' : `${Math.round(v)} ms`);
  const row = (label, suffix) => {
    const d = metrics[`http_req_duration${suffix}`]?.values ?? {};
    const f = metrics[`http_req_failed${suffix}`]?.values ?? {};
    return `| ${label} | ${ms(d.med)} | ${ms(d['p(95)'])} | ${ms(d['p(99)'])} | ${((f.rate ?? 0) * 100).toFixed(2)}% |`;
  };
  const reqs = metrics.http_reqs.values;
  return {
    stdout: [
      `### ${__ENV.STACK === 'reader' ? 'Rust reader' : 'Express only'}: ${CACHED ? 'with nginx cache' : 'without cache (every request reaches the API)'}`,
      '',
      `${READERS} readers, ${BOOKS} books, ${reqs.count} requests, ${Math.round(reqs.rate)} requests/s`,
      '',
      '| Route | Median | p95 | p99 | Failed |',
      '|---|---|---|---|---|',
      ...['fields', 'catalog', 'detail', 'search'].map((n) => row(n, `{name:${n}}`)),
      row('all', ''),
      '',
      `Failures by status: ${Object.keys(failures).filter((s) => metrics[`failed_${s}`]).map((s) => `${s} (${metrics[`failed_${s}`].values.count})`).join(', ') || 'none'}`,
      '',
    ].join('\n'),
  };
}

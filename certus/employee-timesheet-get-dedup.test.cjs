'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const portalPath = path.join(__dirname, 'operacao-schedules-v2.js');
const portalLines = fs.readFileSync(portalPath, 'utf8').split('\n');
// Exercise the exact cache allowlist and api() wrapper used by the browser, not a copy.
const cacheStart = portalLines.findIndex(line => line.startsWith('const NAVIGATION_READ_CACHE_PATHS='));
const apiWrapper = portalLines.findIndex((line, index) => index > cacheStart && line.startsWith('async function api(path,opts={}'));
assert.ok(cacheStart >= 0 && apiWrapper > cacheStart, 'the production GET-cache declarations must remain discoverable');
const cacheRuntime = `${portalLines.slice(cacheStart, apiWrapper + 1).join('\n')}\nglobalThis.__apiUnderTest=api; globalThis.__ttlUnderTest=NAVIGATION_READ_CACHE_TTL_MS;`;

function harness(fetcher) {
  let now = 1_000;
  const requests = [];
  const user = { id: 'employee-1', company_id: 'company-1', role: 'employee', branch_ids: null };
  const apiUncached = async (url, options) => {
    requests.push({ url, options });
    return fetcher ? fetcher(url, options, requests.length) : { url, call: requests.length, nested: { value: 1 } };
  };
  const Clock = class extends Date { static now() { return now; } };
  const context = { user, apiUncached, Date: Clock, structuredClone: globalThis.structuredClone };
  vm.runInNewContext(cacheRuntime, context, { filename: 'operacao-schedules-v2.js#read-cache' });
  return { api: context.__apiUnderTest, requests, ttl: context.__ttlUnderTest, advance(ms) { now += ms; } };
}

const currentMonthUrl = '/api/employee/timesheet?year=2026&month=12';

test('worker overview and timesheet view deduplicate an identical in-flight employee report', async () => {
  let resolveFetch;
  const pending = new Promise(resolve => { resolveFetch = resolve; });
  const h = harness(() => pending);
  const first = h.api(currentMonthUrl);
  const second = h.api(currentMonthUrl);
  assert.equal(h.requests.length, 1, 'one underlying HTTP GET should serve overlapping identical page requests');
  resolveFetch({ days: [{ date: '2026-12-01' }], summary: { bankBalanceMinutes: 60 } });
  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('same-period navigation reuses only the short-lived cached report and expires at the configured bound', async () => {
  const h = harness();
  const first = await h.api(currentMonthUrl);
  first.nested.value = 99;
  const second = await h.api(currentMonthUrl);
  assert.equal(h.requests.length, 1, 'returning from Meu ponto to Espelho within the TTL must not issue a duplicate GET');
  assert.equal(second.nested.value, 1, 'cached reports are returned as independent copies');
  assert.equal(h.ttl, 5_000, 'the employee report cache remains bounded to five seconds');
  h.advance(h.ttl + 1);
  await h.api(currentMonthUrl);
  assert.equal(h.requests.length, 2, 'a report is fetched again after the bounded TTL');
});

test('query variants stay separate; explicit form refreshes bypass and invalidate navigation cache', async () => {
  const h = harness();
  await h.api(currentMonthUrl);
  await h.api('/api/employee/timesheet?year=2026&month=11');
  assert.equal(h.requests.length, 2, 'different reporting periods must not share a cached response');
  await h.api(currentMonthUrl, { bypassNavigationReadCache: true });
  assert.equal(h.requests.length, 3, 'the explicit Consultar action must always make a fresh request');
  assert.equal(h.requests[2].options.bypassNavigationReadCache, undefined, 'the UI-only cache option must not leak into fetch');
  await h.api('/api/clock-events', { method: 'POST', body: '{}' });
  await h.api(currentMonthUrl);
  assert.equal(h.requests.length, 5, 'non-GET requests invalidate the report cache before and after the mutation');
});

test('timesheet submit handler opts out of navigation cache for explicit refresh', () => {
  const source = fs.readFileSync(portalPath, 'utf8');
  assert.match(source, /api\(`\/api\/employee\/timesheet\?year=\$\{year\}&month=\$\{month\}`,\{bypassNavigationReadCache:true\}\)/);
});

test('unlisted expensive and download routes remain uncached', async () => {
  const h = harness();
  const url = '/api/employee/timesheet.pdf?year=2026&month=12';
  await h.api(url);
  await h.api(url);
  assert.equal(h.requests.length, 2);
});

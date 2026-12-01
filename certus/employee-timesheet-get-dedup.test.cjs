'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const portalPath = path.join(__dirname, 'operacao-schedules-v2.js');
const portalSource = fs.readFileSync(portalPath, 'utf8');
const portalLines = portalSource.split('\n');
// Exercise the exact cache allowlist and api() wrapper used by the browser, not a copy.
const cacheStart = portalLines.findIndex(line => line.startsWith('const NAVIGATION_READ_CACHE_PATHS='));
const apiWrapper = portalLines.findIndex((line, index) => index > cacheStart && line.startsWith('async function api(path,opts={}'));
assert.ok(cacheStart >= 0 && apiWrapper > cacheStart, 'the production GET-cache declarations must remain discoverable');
const cacheRuntime = `${portalLines.slice(cacheStart, apiWrapper + 1).join('\n')}\nglobalThis.__apiUnderTest=api; globalThis.__ttlUnderTest=NAVIGATION_READ_CACHE_TTL_MS; globalThis.__invalidateNavigationReadCache=invalidateNavigationReadCache;`;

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
  return {
    api: context.__apiUnderTest,
    requests,
    ttl: context.__ttlUnderTest,
    invalidate: context.__invalidateNavigationReadCache,
    setUser(nextUser) { context.user = nextUser; },
    advance(ms) { now += ms; },
  };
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

test('token rotation or a fresh login creates a separate cache session for the same principal', async () => {
  const h = harness();
  await h.api(currentMonthUrl);
  h.invalidate(); // Production calls this before replacing the access token or starting a fresh login.
  await h.api(currentMonthUrl);
  assert.equal(h.requests.length, 2, 'same employee and period must refetch after token/session identity changes');
  assert.match(portalSource, /invalidateNavigationReadCache\(\);token=d\.access_token;user=\{\.\.\.\(user\|\|\{\}\),\.\.\.d\.user\}/, 'refresh-token rotation must invalidate before replacing the access token');
  assert.match(portalSource, /invalidateNavigationReadCache\(\);token=d\.access_token;user=d\.user;/, 'fresh login must start a new cache session');
});

test('cache keys isolate employee, company and role/branch authorization scope', async () => {
  const h = harness();
  await h.api(currentMonthUrl);
  h.setUser({ id: 'employee-2', company_id: 'company-1', role: 'employee', branch_ids: null });
  await h.api(currentMonthUrl);
  h.setUser({ id: 'employee-1', company_id: 'company-2', role: 'employee', branch_ids: null });
  await h.api(currentMonthUrl);
  h.setUser({ id: 'employee-1', company_id: 'company-1', role: 'manager', branch_ids: ['branch-a'] });
  await h.api(currentMonthUrl);
  assert.equal(h.requests.length, 4, 'reports must not cross employee, company, role, or branch scope');
});

test('query variants, including period and filters, stay separate', async () => {
  const h = harness();
  await h.api(currentMonthUrl);
  await h.api('/api/employee/timesheet?year=2026&month=11');
  await h.api('/api/employee/timesheet?year=2026&month=12&filter=approved');
  assert.equal(h.requests.length, 3, 'different reporting periods or filters must not share a cached response');
});

test('logout and cache clear force a fresh read before the same account signs in again', async () => {
  const h = harness();
  await h.api(currentMonthUrl);
  h.invalidate(); // logout and fresh-login lifecycle hooks both use the same clear + monotonic epoch.
  await h.api(currentMonthUrl);
  assert.equal(h.requests.length, 2, 'logout must clear the old session report even when the next login is the same account');
  assert.match(portalSource, /function logout\(note=''\)\{invalidateNavigationReadCache\(\);/);
  assert.match(portalSource, /function login\(note=''\)\{invalidateNavigationReadCache\(\);/);
});

test('old in-flight responses cannot repopulate a cache after session invalidation', async () => {
  const resolvers = [];
  const h = harness(() => new Promise(resolve => { resolvers.push(resolve); }));
  const oldSessionRead = h.api(currentMonthUrl);
  h.invalidate();
  const newSessionRead = h.api(currentMonthUrl);
  assert.equal(h.requests.length, 2, 'the new session must not join an old-session in-flight request');
  resolvers[0]({ session: 'old' });
  assert.deepEqual(await oldSessionRead, { session: 'old' });
  resolvers[1]({ session: 'new' });
  assert.deepEqual(await newSessionRead, { session: 'new' });
  assert.deepEqual(await h.api(currentMonthUrl), { session: 'new' }, 'only the current-session response is retained');
  assert.equal(h.requests.length, 2, 'the stale response must not overwrite the new session cache entry');
});

test('non-GET mutations invalidate cached reports and UI-only options do not leak into fetch', async () => {
  const h = harness();
  await h.api(currentMonthUrl);
  await h.api(currentMonthUrl, { bypassNavigationReadCache: true });
  assert.equal(h.requests.length, 2, 'the explicit Consultar action must always make a fresh request');
  assert.equal(h.requests[1].options.bypassNavigationReadCache, undefined, 'the UI-only cache option must not leak into fetch');
  await h.api('/api/clock-events', { method: 'POST', body: '{}' });
  await h.api(currentMonthUrl);
  assert.equal(h.requests.length, 4, 'non-GET requests invalidate the report cache before and after the mutation');
});

test('timesheet submit handler opts out of navigation cache for explicit refresh', () => {
  assert.match(portalSource, /api\(`\/api\/employee\/timesheet\?year=\$\{year\}&month=\$\{month\}`\s*,\s*\{bypassNavigationReadCache:true\}\)/);
});

test('unlisted expensive and download routes remain uncached', async () => {
  const h = harness();
  const url = '/api/employee/timesheet.pdf?year=2026&month=12';
  await h.api(url);
  await h.api(url);
  assert.equal(h.requests.length, 2);
});

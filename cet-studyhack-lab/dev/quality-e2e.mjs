// DEV ONLY - release-quality concurrency and defensive probes.
// Runs the real handler, gate, visitor tickets and quota CAS against an
// in-memory database, with the credential-free fake cloud over loopback HTTP.
import http from 'node:http';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { createAppHandler } from '../functions/handler.mjs';
import { createAiGate } from '../functions/gate.mjs';
import { createQuotaManager } from '../functions/quota.mjs';
import { __resetResourceCache } from '../functions/resources.mjs';
import { renderMarkdown } from '../web/markdown.js';
import { createFakeCloud } from './fake-cloud.mjs';

const clone = value => value === undefined ? undefined : structuredClone(value);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const PRIMARY_KEYS = {
  ai_budget: ['window_start'],
  ai_visitor_usage: ['visitor_hash', 'window_start'],
  ai_issuance: ['ip_hash', 'window_start'],
  ai_reservations: ['reservation_id'],
  ai_usage_log: ['reservation'],
  ai_resource_bindings: ['binding_key'],
};

class MemoryCasDb {
  constructor() {
    this.tables = new Map();
    this.stats = { updates: 0, versionMismatches: 0 };
  }
  from(table) { return new Query(this, table); }
  rows(table) { return this.tables.get(table) || []; }
  matches(row, filters) {
    return filters.every(([operator, column, expected]) => {
      if (operator === 'eq') return row[column] === expected;
      if (operator === 'lte') return row[column] <= expected;
      throw new Error(`unsupported_filter:${operator}`);
    });
  }
}

class Query {
  constructor(db, table) {
    this.db = db;
    this.table = table;
    this.mode = 'select';
    this.filters = [];
    this.returning = false;
    this.payload = null;
  }
  select() {
    if (this.mode === 'update') this.returning = true;
    return this;
  }
  update(payload) { this.mode = 'update'; this.payload = payload; return this; }
  insert(payload) { this.mode = 'insert'; this.payload = payload; return this; }
  insertIfAbsent(payload) { this.mode = 'insertIfAbsent'; this.payload = payload; return this; }
  eq(column, value) { this.filters.push(['eq', column, value]); return this; }
  lte(column, value) { this.filters.push(['lte', column, value]); return this; }
  then(resolve, reject) { return this.execute().then(resolve, reject); }

  async execute() {
    const table = this.db.tables.get(this.table) || [];
    const keys = PRIMARY_KEYS[this.table];
    if (!keys) throw new Error(`unknown_table:${this.table}`);
    if (this.mode === 'select') {
      return { data: clone(table.filter(row => this.db.matches(row, this.filters))), error: null };
    }
    if (this.mode === 'insert' || this.mode === 'insertIfAbsent') {
      const incoming = Array.isArray(this.payload) ? this.payload : [this.payload];
      const added = [];
      for (const row of incoming) {
        const duplicate = table.some(existing => keys.every(key => existing[key] === row[key]));
        if (duplicate) {
          if (this.mode === 'insert') return { data: null, error: { code: '23505' } };
          continue;
        }
        table.push(clone(row));
        added.push(clone(row));
      }
      this.db.tables.set(this.table, table);
      return { data: added, error: null };
    }
    if (this.mode === 'update') {
      this.db.stats.updates += 1;
      const hasVersion = this.filters.some(([, column]) => column === 'record_version');
      if (hasVersion && !table.some(row => this.db.matches(row, this.filters))) {
        this.db.stats.versionMismatches += 1;
      }
      const affected = [];
      for (const row of table) {
        if (!this.db.matches(row, this.filters)) continue;
        Object.assign(row, clone(this.payload));
        affected.push(clone(row));
      }
      return { data: this.returning ? affected : null, error: null };
    }
    throw new Error(`unsupported_operation:${this.mode}`);
  }
}

const FEATURES = { train: true, explain: true, grade: true, recommend: true, scan: true };
const BASE_QUOTA = {
  dailyBudgetCredits: 10000,
  reserveCredits: 2,
  visitorMaxRequests: 1000,
  issueMaxPerIp: 1000,
};
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PASSAGE = 'Many students now read course materials on screens instead of paper. The habit changes how they notice evidence, compare details and remember what they read.';
process.env.CET_SCAN_MODEL = 'fixture-model';
process.env.CET_SCAN_VERIFIED = '1';

async function createRuntime({ quota = {}, delayMs = 12 } = {}) {
  const clock = { value: Date.now() };
  const db = new MemoryCasDb();
  const logs = [];
  const manager = createQuotaManager({
    db,
    config: { ...BASE_QUOTA, ...quota },
    now: () => clock.value,
    logger: line => logs.push(line),
  });
  const gate = createAiGate({
    secret: 'release-quality-secret-'.padEnd(48, 'x'),
    features: FEATURES,
    quota: manager,
    trustForwardedIp: false,
    secureCookies: false,
  });
  const cloud = createFakeCloud({ delayMs });
  __resetResourceCache();
  const handler = createAppHandler({ cloud, gate, resourceCoordinator: manager.coordinator });
  const server = http.createServer(async (req, res) => {
    try {
      if (!req.url.startsWith('/functions/v1/app')) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      const controller = new AbortController();
      res.once('close', () => { if (!res.writableEnded) controller.abort(); });
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(',') : String(value));
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = new Request(`http://127.0.0.1${req.url}`, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
        signal: controller.signal,
      });
      const response = await handler(request);
      const outHeaders = {};
      response.headers.forEach((value, key) => { outHeaders[key] = value; });
      res.writeHead(response.status, outHeaders);
      if (response.body) {
        const reader = response.body.getReader();
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(Buffer.from(value));
          }
        } catch { /* client gone */ }
      }
      res.end();
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end('server error');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    db, manager, gate, cloud, handler, server, clock, logs,
    base: `http://127.0.0.1:${port}`,
    async close() {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

async function visitor(runtime) {
  const response = await fetch(`${runtime.base}/functions/v1/app?action=visitor`, {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin' },
  });
  if (response.status !== 200) throw new Error(`visitor issue failed: ${response.status} ${await response.text()}`);
  return response.headers.get('set-cookie').split(';')[0];
}

function visitorId(cookie) {
  const token = cookie.slice(cookie.indexOf('=') + 1);
  return JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8')).id;
}

function parseSse(text) {
  const frames = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data: ')) continue;
    try { frames.push(JSON.parse(line.slice(6))); } catch { /* ignore */ }
  }
  return frames;
}

async function action(runtime, actionName, payload, cookie, { timeout = 30000, signal } = {}) {
  const started = performance.now();
  const timeoutSignal = AbortSignal.timeout(timeout);
  const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  try {
    const response = await fetch(`${runtime.base}/functions/v1/app?action=${actionName}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(payload),
      signal: combined,
    });
    const requestId = response.headers.get('x-request-id');
    const text = await response.text();
    const elapsedMs = performance.now() - started;
    if (response.status === 200) {
      const frames = parseSse(text);
      const done = frames.find(frame => frame.type === 'done');
      const failure = frames.find(frame => frame.type === 'error');
      const result = frames.find(frame => frame.type === 'result');
      return {
        status: 200,
        elapsedMs,
        requestId,
        completed: done?.state === 'completed',
        cached: result?.cached === true,
        code: failure?.code || (done ? '' : 'sse_incomplete'),
        frames,
      };
    }
    let body = {};
    try { body = JSON.parse(text); } catch { /* plain text */ }
    return { status: response.status, elapsedMs, code: body.error || 'http_error' };
  } catch (error) {
    return {
      status: 0,
      elapsedMs: performance.now() - started,
      code: error?.name === 'TimeoutError' ? 'timeout' : error?.name === 'AbortError' ? 'aborted' : 'transport_error',
    };
  }
}

function percentile(values, ratio) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1);
  return Number(sorted[index].toFixed(2));
}

function stats(values) {
  return {
    count: values.length,
    p50: percentile(values, 0.5),
    p95: percentile(values, 0.95),
    p99: percentile(values, 0.99),
    max: values.length ? Number(Math.max(...values).toFixed(2)) : null,
  };
}

async function pool(total, concurrency, task) {
  const output = new Array(total);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= total) return;
      output[index] = await task(index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(total, concurrency) }, worker));
  return output;
}

function memoryProbe() {
  const start = process.memoryUsage().rss;
  let peak = start;
  const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 20);
  return {
    stop() {
      clearInterval(timer);
      peak = Math.max(peak, process.memoryUsage().rss);
      return { startRssMb: Number((start / 1048576).toFixed(1)), peakRssMb: Number((peak / 1048576).toFixed(1)) };
    },
  };
}

function summarize(outcomes) {
  const completed = outcomes.filter(item => item.status === 200 && item.completed);
  const sseErrors = outcomes.filter(item => item.status === 200 && !item.completed);
  const busy = outcomes.filter(item => item.code === 'busy');
  const quota = outcomes.filter(item => /quota_exceeded|budget_blocked/.test(item.code));
  const timeouts = outcomes.filter(item => item.code === 'timeout');
  const transport = outcomes.filter(item => item.status === 0 && item.code !== 'timeout');
  const other = outcomes.filter(item => item.status !== 200 && item.status !== 0 && item.code !== 'busy' && !/quota_exceeded|budget_blocked/.test(item.code));
  return {
    total: outcomes.length,
    completed: completed.length,
    sseErrors: sseErrors.length,
    busy: busy.length,
    quota: quota.length,
    timeouts: timeouts.length,
    transport: transport.length,
    other: other.length,
    codes: Object.fromEntries([...new Set(outcomes.map(item => item.code || `http_${item.status}`))]
      .map(code => [code, outcomes.filter(item => (item.code || `http_${item.status}`) === code).length])),
    latencyMs: stats(completed.map(item => item.elapsedMs)),
    requestIds: [...new Set(completed.map(item => item.requestId).filter(Boolean))],
  };
}

const report = {
  environment: {
    platform: process.platform,
    release: os.release(),
    node: process.version,
    cpuCount: os.cpus().length,
    fixtureDelayMs: 12,
    handlerConcurrencyCap: 4,
    transport: '127.0.0.1 loopback HTTP, fake cloud, in-memory strict CAS database',
  },
  startedAt: new Date().toISOString(),
};

// 1. Load tiers: light reads and simulated cloud calls.
{
  const runtime = await createRuntime();
  try {
    const cookie = await visitor(runtime);
    const health = [];
    for (const level of [1, 5, 20, 50]) {
      const memory = memoryProbe();
      const started = performance.now();
      const outcomes = await pool(100, level, async () => {
        const at = performance.now();
        const response = await fetch(`${runtime.base}/functions/v1/app?action=health`, { signal: AbortSignal.timeout(5000) });
        await response.text();
        return {
          status: response.status,
          elapsedMs: performance.now() - at,
          completed: response.status === 200,
          code: response.status === 200 ? '' : 'http_error',
        };
      });
      const durationMs = performance.now() - started;
      const summary = summarize(outcomes);
      const mem = memory.stop();
      health.push({ level, total: 100, durationMs: Number(durationMs.toFixed(2)), ...summary, ...mem });
    }

    const cloud = [];
    for (const level of [1, 5, 20, 50]) {
      const tierRuntime = await createRuntime({ quota: { visitorMaxRequests: 1000 } });
      const tierCookie = await visitor(tierRuntime);
      const before = tierRuntime.cloud.getEventsPosted();
      const memory = memoryProbe();
      const started = performance.now();
      const outcomes = await pool(20, level, () => action(tierRuntime, 'explain', {
        section: 'translation', level: 'CET4', text: PASSAGE,
      }, tierCookie, { timeout: 30000 }));
      const durationMs = performance.now() - started;
      await delay(100);
      const summary = summarize(outcomes);
      const mem = memory.stop();
      const budget = tierRuntime.db.rows('ai_budget')[0] || {};
      cloud.push({
        level, total: 20, durationMs: Number(durationMs.toFixed(2)), ...summary,
        upstreamCalls: tierRuntime.cloud.getEventsPosted() - before,
        spentCredits: budget.spent_credits ?? null,
        reservedCredits: budget.reserved_credits ?? null,
        activeReservations: Object.keys(budget.active_reservations || {}).length,
        ...mem,
      });
      await tierRuntime.close();
    }
    report.loadTiers = { health, cloud };
  } finally {
    await runtime.close();
  }
}

// 2. Same visitor, 3 allowed calls, 20 simultaneous requests.
{
  const runtime = await createRuntime({ quota: { visitorMaxRequests: 3 } });
  try {
    const cookie = await visitor(runtime);
    const before = runtime.cloud.getEventsPosted();
    const outcomes = await pool(20, 20, () => action(runtime, 'explain', {
      section: 'translation', level: 'CET4', text: PASSAGE,
    }, cookie, { timeout: 30000 }));
    await delay(500);
    const summary = summarize(outcomes);
    const budget = runtime.db.rows('ai_budget')[0] || {};
    const usage = runtime.db.rows('ai_visitor_usage')[0] || {};
    report.quotaContention = {
      expected: { completed: 3, upstreamCalls: 3, visitorCount: 3, usageLogs: 3, spentCredits: 6 },
      ...summary,
      upstreamCalls: runtime.cloud.getEventsPosted() - before,
      visitorCount: usage.request_count ?? null,
      usageLogs: runtime.db.rows('ai_usage_log').length,
      spentCredits: budget.spent_credits ?? null,
      reservedCredits: budget.reserved_credits ?? null,
      activeReservations: Object.keys(budget.active_reservations || {}).length,
      versionMismatches: runtime.db.stats.versionMismatches,
    };
  } finally {
    await runtime.close();
  }
}

// 3. Two visitors use the same function and keep separate buckets.
{
  const runtime = await createRuntime({ quota: { visitorMaxRequests: 2 } });
  try {
    const visitorA = await visitor(runtime);
    const visitorB = await visitor(runtime);
    const tasks = [
      ...Array.from({ length: 2 }, () => action(runtime, 'explain', { section: 'translation', text: PASSAGE }, visitorA)),
      ...Array.from({ length: 2 }, () => action(runtime, 'explain', { section: 'translation', text: PASSAGE }, visitorB)),
    ];
    const outcomes = await Promise.all(tasks);
    const thirdA = await action(runtime, 'explain', { section: 'translation', text: PASSAGE }, visitorA);
    const thirdB = await action(runtime, 'explain', { section: 'translation', text: PASSAGE }, visitorB);
    const summary = summarize(outcomes);
    const rows = runtime.db.rows('ai_visitor_usage');
    report.multiVisitor = {
      simultaneous: summary,
      uniqueRequestIds: summary.requestIds.length,
      visitorRows: rows.map(row => ({ hashSuffix: String(row.visitor_hash).slice(-8), count: row.request_count })),
      thirdRequestA: { status: thirdA.status, code: thirdA.code },
      thirdRequestB: { status: thirdB.status, code: thirdB.code },
      usageLogs: runtime.db.rows('ai_usage_log').length,
      logsWithoutContent: runtime.logs.every(line => !PASSAGE.includes(line)),
    };
  } finally {
    await runtime.close();
  }
}

// 4. Mixed success, upstream failure and client cancellation.
{
  const runtime = await createRuntime({ quota: { visitorMaxRequests: 20 } });
  try {
    const cookie = await visitor(runtime);
    const normal = action(runtime, 'explain', { section: 'translation', text: PASSAGE }, cookie);
    const failure = action(runtime, 'explain', {
      section: 'translation', text: `${PASSAGE} FAILTEST-${Date.now()}`,
    }, cookie);
    const controller = new AbortController();
    const cancelled = action(runtime, 'explain', {
      section: 'translation', text: `${PASSAGE} HANGTEST-${Date.now()}`,
    }, cookie, { signal: controller.signal });
    await delay(500);
    controller.abort();
    const normal2 = action(runtime, 'explain', { section: 'translation', text: PASSAGE }, cookie);
    const outcomes = await Promise.all([normal, failure, cancelled, normal2]);
    await delay(700);
    const summary = summarize(outcomes);
    const budgetBefore = structuredClone(runtime.db.rows('ai_budget')[0] || {});
    const beforeCleanup = {
      spentCredits: budgetBefore.spent_credits ?? null,
      reservedCredits: budgetBefore.reserved_credits ?? null,
      activeReservations: Object.keys(budgetBefore.active_reservations || {}).length,
      usageLogs: runtime.db.rows('ai_usage_log').length,
    };
    const recovery = await action(runtime, 'explain', { section: 'translation', text: PASSAGE }, cookie, { timeout: 30000 });
    const health = await fetch(`${runtime.base}/functions/v1/app?action=health`, { signal: AbortSignal.timeout(5000) });
    runtime.clock.value += 10 * 60 * 1000 + 1;
    await runtime.manager.cleanup();
    const budgetAfter = structuredClone(runtime.db.rows('ai_budget')[0] || {});
    report.mixed = {
      summary,
      beforeCleanup,
      recoveryAfterMixed: { status: recovery.status, completed: recovery.completed || false, code: recovery.code },
      healthAfterMixed: health.status,
      afterCleanup: {
        spentCredits: budgetAfter.spent_credits ?? null,
        reservedCredits: budgetAfter.reserved_credits ?? null,
        activeReservations: Object.keys(budgetAfter.active_reservations || {}).length,
        expiredReservations: runtime.db.rows('ai_reservations').filter(row => row.status === 'expired').length,
        usageLogs: runtime.db.rows('ai_usage_log').length,
      },
    };
  } finally {
    await runtime.close();
  }
}

// 5. Cross-visitor OCR cache reuse.
{
  const runtime = await createRuntime({ quota: { visitorMaxRequests: 5 } });
  try {
    const visitorA = await visitor(runtime);
    const visitorB = await visitor(runtime);
    const visitorAId = visitorId(visitorA);
    const visitorBId = visitorId(visitorB);
    const before = runtime.cloud.getEventsPosted();
    const scan = cookie => action(runtime, 'scan', {
      target: 'writing', level: 'CET4', structured: true, image: `data:image/png;base64,${PNG_1PX}`,
    }, cookie);
    const firstA = await scan(visitorA);
    const secondA = await scan(visitorA);
    const firstB = await scan(visitorB);
    const rowA = runtime.db.rows('ai_visitor_usage').find(row => row.visitor_hash === visitorAId);
    const rowB = runtime.db.rows('ai_visitor_usage').find(row => row.visitor_hash === visitorBId);
    const budget = runtime.db.rows('ai_budget')[0] || {};
    report.crossVisitorCache = {
      firstA: { status: firstA.status, completed: firstA.completed, cached: firstA.cached },
      secondA: { status: secondA.status, completed: secondA.completed, cached: secondA.cached },
      firstB: { status: firstB.status, completed: firstB.completed, cached: firstB.cached },
      upstreamCalls: runtime.cloud.getEventsPosted() - before,
      visitorACount: rowA?.request_count ?? 0,
      visitorBCount: rowB?.request_count ?? 0,
      spentCredits: budget.spent_credits ?? null,
      reservedCredits: budget.reserved_credits ?? null,
    };
  } finally {
    await runtime.close();
  }
}

// 6. Oversized JSON is fully parsed before validation; Markdown escapes markup.
{
  const runtime = await createRuntime();
  try {
    const cookie = await visitor(runtime);
    const huge = 'x'.repeat(8 * 1024 * 1024);
    const memory = memoryProbe();
    const started = performance.now();
    const response = await fetch(`${runtime.base}/functions/v1/app?action=explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify({ section: 'translation', text: huge }),
      signal: AbortSignal.timeout(30000),
    });
    const body = await response.json();
    const elapsedMs = performance.now() - started;
    const mem = memory.stop();
    const malicious = '<script>alert(1)</script><img src=x onerror=alert(2)>[x](javascript:alert(3))';
    const rendered = renderMarkdown(malicious);
    const health = await fetch(`${runtime.base}/functions/v1/app?action=health`);
    report.defensive = {
      oversizedJson: { status: response.status, code: body.error, bytes: huge.length, elapsedMs: Number(elapsedMs.toFixed(2)), ...mem },
      markdown: {
        escapesScript: !rendered.includes('<script'),
        escapesImage: !rendered.includes('<img'),
        escapesJavascriptUrl: !/href=["']javascript:/i.test(rendered),
      },
      securityHeaders: Object.fromEntries([...health.headers].filter(([key]) => /content-security|x-frame|x-content-type|referrer-policy|permissions-policy|strict-transport/i.test(key))),
    };
  } finally {
    await runtime.close();
  }
}

// 7. Refusal paths must not reserve quota or contact the cloud.
{
  const runtime = await createRuntime();
  try {
    const cookie = await visitor(runtime);
    const beforeCalls = runtime.cloud.getEventsPosted();
    const send = (actionName, payload, headers = {}, method = 'POST') => fetch(
      `${runtime.base}/functions/v1/app?action=${actionName}`,
      {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: method === 'POST' ? JSON.stringify(payload) : undefined,
      },
    );
    const validTrain = {
      level: 'CET4',
      material: {
        sentences: [
          { id: 's1', text: 'Some students read on screens every day.' },
          { id: 's2', text: 'All screens cause eye strain, according to the claim.' },
          { id: 's3', text: 'Reading habits vary from person to person.' },
        ],
        question: {
          stem: 'What can we learn about screen reading?',
          options: [
            { key: 'A', text: 'All screens cause eye strain.' },
            { key: 'B', text: 'Some students read on screens.' },
            { key: 'C', text: 'Habits never vary.' },
            { key: 'D', text: 'Nobody reads on paper.' },
          ],
        },
      },
      attempt: { choice: 'A', evidence: ['s2'], confidence: 'medium' },
    };
    const missingTicketValid = await send('train', validTrain);
    const crossSiteValid = await send('train', validTrain, { cookie, 'sec-fetch-site': 'cross-site' });
    const missingTicket = await send('train', {});
    const crossSite = await send('train', {}, { cookie, 'sec-fetch-site': 'cross-site' });
    const invalidSection = await send('explain', { section: 'nope', text: PASSAGE }, { cookie });
    const shortText = await send('explain', { section: 'translation', text: 'hi' }, { cookie });
    const badImage = await send('scan', { target: 'writing', image: 'not-an-image' }, { cookie });
    const wrongMethod = await send('train', {}, { cookie }, 'GET');
    const unknown = await send('unknown', {}, { cookie });
    const rowsAfter = runtime.db.rows('ai_visitor_usage');
    report.refusals = {
      missingTicketValid: { status: missingTicketValid.status, code: (await missingTicketValid.json()).error },
      crossSiteValid: { status: crossSiteValid.status, code: (await crossSiteValid.json()).error },
      missingTicketInvalidBody: { status: missingTicket.status, code: (await missingTicket.json()).error },
      crossSiteInvalidBody: { status: crossSite.status, code: (await crossSite.json()).error },
      invalidSection: { status: invalidSection.status, code: (await invalidSection.json()).error },
      shortText: { status: shortText.status, code: (await shortText.json()).error },
      badImage: { status: badImage.status, code: (await badImage.json()).error },
      wrongMethod: { status: wrongMethod.status, code: (await wrongMethod.json()).error },
      unknown: { status: unknown.status, code: (await unknown.json()).error },
      upstreamDelta: runtime.cloud.getEventsPosted() - beforeCalls,
      reservations: runtime.db.rows('ai_reservations').length,
      usageLogs: runtime.db.rows('ai_usage_log').length,
      visitorRows: rowsAfter.length,
    };
  } finally {
    await runtime.close();
  }
}

// 8. A chunked body without Content-Length is cut off by the streaming cap.
{
  let pulledBytes = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (pulledBytes >= 1024 * 1024) {
        controller.close();
        return;
      }
      const chunk = new Uint8Array(64 * 1024);
      pulledBytes += chunk.byteLength;
      controller.enqueue(chunk);
    },
  });
  const gate = {
    features: { train: true, explain: true, grade: true, recommend: true, scan: true },
    requiresVisitor: false,
    authorize: async () => ({ ok: true }),
    admit: async () => ({ ok: true, async settle() {} }),
    issueVisitor: async () => ({ ok: true, setCookie: 'cet_visitor=test; Path=/' }),
  };
  const direct = createAppHandler({ gate });
  const response = await direct(new Request('http://local/functions/v1/app?action=explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    duplex: 'half',
  }));
  const payload = await response.json();
  report.streamCap = {
    status: response.status,
    code: payload.error,
    pulledBytes,
    totalOfferedBytes: 1024 * 1024,
  };
}

const checks = [];
const check = (name, condition, detail = '') => {
  checks.push({ name, ok: Boolean(condition), detail });
  if (!condition) console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
};

check('20 simultaneous requests against 3 calls complete exactly 3',
  report.quotaContention.completed === 3 && report.quotaContention.busy === 16
  && report.quotaContention.quota === 1,
  JSON.stringify({ completed: report.quotaContention.completed, busy: report.quotaContention.busy, quota: report.quotaContention.quota }));
check('3 allowed calls make exactly 3 upstream calls',
  report.quotaContention.upstreamCalls === 3);
check('3 allowed calls settle exactly 3 times with 6 credits spent',
  report.quotaContention.usageLogs === 3 && report.quotaContention.spentCredits === 6
  && report.quotaContention.reservedCredits === 0 && report.quotaContention.visitorCount === 3,
  JSON.stringify({
    logs: report.quotaContention.usageLogs, spent: report.quotaContention.spentCredits,
    reserved: report.quotaContention.reservedCredits, visitor: report.quotaContention.visitorCount,
  }));
check('two visitors keep separate quotas and request IDs',
  report.multiVisitor.simultaneous.completed === 4
  && report.multiVisitor.uniqueRequestIds === 4
  && report.multiVisitor.visitorRows.every(row => row.count === 2)
  && report.multiVisitor.thirdRequestA.status === 429
  && report.multiVisitor.thirdRequestB.status === 429);
check('mixed failure retains unknown usage until cleanup and service recovers',
  report.mixed.summary.completed === 2 && report.mixed.summary.sseErrors === 1
  && report.mixed.summary.transport === 1 && report.mixed.beforeCleanup.reservedCredits === 4
  && report.mixed.recoveryAfterMixed.completed === true
  && report.mixed.afterCleanup.reservedCredits === 0 && report.mixed.afterCleanup.activeReservations === 0);
check('same-visitor photo reuse is cached and still consumes request quota',
  report.crossVisitorCache.firstA.cached === false
  && report.crossVisitorCache.secondA.cached === true
  && report.crossVisitorCache.visitorACount === 2);
check('another visitor cannot reuse the photo cache',
  report.crossVisitorCache.firstB.cached === false
  && report.crossVisitorCache.upstreamCalls === 2
  && report.crossVisitorCache.visitorBCount === 1
  && report.crossVisitorCache.spentCredits === 4,
  JSON.stringify(report.crossVisitorCache));
check('unauthenticated and cross-site invalid bodies are rejected before parsing',
  report.refusals.missingTicketInvalidBody.status === 401
  && report.refusals.crossSiteInvalidBody.status === 403,
  JSON.stringify({ missing: report.refusals.missingTicketInvalidBody, cross: report.refusals.crossSiteInvalidBody }));
check('refusal paths never reserve, settle or call upstream',
  report.refusals.upstreamDelta === 0 && report.refusals.reservations === 0
  && report.refusals.usageLogs === 0);
check('8 MiB JSON is rejected by the request limit',
  report.defensive.oversizedJson.status === 413
  && report.defensive.oversizedJson.code === 'request_too_large',
  JSON.stringify(report.defensive.oversizedJson));
check('streaming body cap cancels before consuming the whole payload',
  report.streamCap.status === 413 && report.streamCap.code === 'request_too_large'
  && report.streamCap.pulledBytes < report.streamCap.totalOfferedBytes,
  JSON.stringify(report.streamCap));
check('Markdown escapes script, image and javascript URL payloads',
  Object.values(report.defensive.markdown).every(Boolean));
check('cloud load tiers never exceed the 4-slot process cap',
  report.loadTiers.cloud.every(tier => (tier.level === 1 ? tier.completed === 20 : tier.completed <= 4)
    && tier.upstreamCalls === tier.completed && tier.timeouts === 0));
report.assertions = {
  passed: checks.filter(item => item.ok).length,
  total: checks.length,
  checks,
};
report.finishedAt = new Date().toISOString();
console.log(JSON.stringify(report, null, 2));
if (checks.some(item => !item.ok)) process.exitCode = 1;

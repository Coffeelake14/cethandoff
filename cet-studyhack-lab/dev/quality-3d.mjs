// DEV ONLY - sustained 3D graph interaction probe.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const base = process.env.CET_TEST_BASE || 'http://127.0.0.1:4327';
const chrome = process.env.CET_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = mkdtempSync(join(tmpdir(), 'cet-quality-3d-'));
const browser = spawn(chrome, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1366,768', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });

let ws;
let nextId = 0;
const pending = new Map();
const exceptions = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++nextId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}
async function waitFor(expression, label) {
  for (let index = 0; index < 250; index++) {
    if (await evaluate(expression)) return;
    await delay(40);
  }
  throw new Error(`timeout: ${label}`);
}
async function click(selector) {
  const point = await evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = nodes.find(node => node.getClientRects().length) || nodes[0];
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!point) throw new Error(`missing ${selector}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  await delay(80);
}
async function heap() {
  const metrics = await send('Performance.getMetrics');
  const valueOf = name => Number(metrics.metrics.find(item => item.name === name)?.value || 0);
  return {
    usedMb: Number((valueOf('JSHeapUsedSize') / 1048576).toFixed(2)),
    totalMb: Number((valueOf('JSHeapTotalSize') / 1048576).toFixed(2)),
    nodes: valueOf('Nodes'),
    documents: valueOf('Documents'),
    layouts: valueOf('LayoutCount'),
    styleRecalcs: valueOf('RecalcStyleCount'),
  };
}

try {
  const endpoint = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error('Chrome endpoint timeout')), 15000);
    browser.stderr.on('data', chunk => {
      text += chunk.toString();
      const match = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
    browser.on('error', reject);
  });
  const targets = await (await fetch(`${endpoint.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '')}/json/list`)).json();
  const page = targets.find(target => target.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const item = pending.get(message.id);
      if (!item) return;
      pending.delete(message.id);
      if (message.error) item.reject(new Error(message.error.message));
      else item.resolve(message.result);
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails?.text || 'exception');
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Performance.enable');
  await send('HeapProfiler.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: base });
  await waitFor(`document.readyState === 'complete' && document.body.dataset.view === 'command' && !document.getElementById('stationSwitcherPop').hidden`, 'level prompt ready');
  await click('#stationSwitcherPop [data-exam-level=CET4]');
  await waitFor(`document.readyState !== 'loading' && document.querySelectorAll('.graph-node').length === 13`, 'command center ready');
  await delay(500);

  const heapGc = async () => {
    await send('HeapProfiler.collectGarbage');
    await delay(100);
    return heap();
  };
  const before = await heapGc();
  const blank = await evaluate(`(() => {
    const v = document.getElementById('graphViewport').getBoundingClientRect();
    const x = v.left + 24;
    const y = v.top + 24;
    if (document.elementFromPoint(x, y)?.closest('button')) return null;
    return { x, y, left: v.left, top: v.top, width: v.width, height: v.height };
  })()`);
  if (!blank) throw new Error('no blank drag point');

  await evaluate(`(() => {
    window.__qualityFrames = 0;
    window.__qualityLongTasks = [];
    window.__qualityStart = performance.now();
    window.__qualityRaf = requestAnimationFrame(function tick() {
      window.__qualityFrames += 1;
      window.__qualityRaf = requestAnimationFrame(tick);
    });
    try {
      window.__qualityObserver = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.__qualityLongTasks.push(entry.duration);
      });
      window.__qualityObserver.observe({ entryTypes: ['longtask'] });
    } catch { window.__qualityObserver = null; }
  })()`);

  const dragStarted = performance.now();
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: blank.x, y: blank.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: blank.x, y: blank.y, button: 'left', clickCount: 1 });
  for (let index = 1; index <= 300; index++) {
    const x = blank.x + Math.sin(index / 18) * Math.min(170, blank.width / 3);
    const y = blank.y + Math.cos(index / 23) * Math.min(95, blank.height / 3);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left' });
    await delay(16);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: blank.x, y: blank.y, button: 'left', clickCount: 1 });
  const dragMs = performance.now() - dragStarted;

  for (let index = 0; index < 16; index++) {
    await send('Input.dispatchMouseEvent', {
      type: 'mouseWheel', x: blank.x, y: blank.y, deltaX: 0, deltaY: index < 8 ? -120 : 120,
    });
    await delay(35);
  }
  await click('#graphReset');

  const cycleStarted = performance.now();
  const cycleHeap = [];
  for (let index = 0; index < 3; index++) {
    await click('#tab-writing');
    await click('#tab-estimator');
    await click('#tab-command');
    await delay(200);
    cycleHeap.push(await heapGc());
  }
  const cycleMs = performance.now() - cycleStarted;
  await delay(500);
  const interaction = await evaluate(`(() => {
    cancelAnimationFrame(window.__qualityRaf);
    window.__qualityObserver?.disconnect();
    const elapsed = performance.now() - window.__qualityStart;
    return {
      frames: window.__qualityFrames,
      fps: Number((window.__qualityFrames / (elapsed / 1000)).toFixed(1)),
      longTasks: window.__qualityLongTasks.length,
      longestTaskMs: window.__qualityLongTasks.length ? Number(Math.max(...window.__qualityLongTasks).toFixed(2)) : 0,
      nodeCount: document.querySelectorAll('#graphNodes .graph-node').length,
      deckCount: document.querySelectorAll('.machine-deck').length,
      tab: document.body.dataset.view,
    };
  })()`);
  const after = await heapGc();
  console.log(JSON.stringify({
    environment: {
      viewport: '1366x768',
      renderer: 'Chrome headless=new with --disable-gpu (software rendering)',
      node: process.version,
    },
    dragMs: Number(dragMs.toFixed(2)),
    cyclesMs: Number(cycleMs.toFixed(2)),
    interaction,
    heap: {
      before,
      cycleHeap,
      after,
      deltaUsedMb: Number((after.usedMb - before.usedMb).toFixed(2)),
      deltaNodes: after.nodes - before.nodes,
      deltaDocuments: after.documents - before.documents,
    },
    exceptions,
  }, null, 2));
} finally {
  try { ws?.close(); } catch { /* ignore */ }
  browser.kill();
  await delay(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}

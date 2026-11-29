import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const base = process.env.CET_TEST_BASE || 'http://127.0.0.1:4329';
const chrome = process.env.CET_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = mkdtempSync(join(tmpdir(), 'cet-features-acceptance-'));
const scanFile = join(profile, 'scan.png');
writeFileSync(scanFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
const browser = spawn(chrome, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1440,1000', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });

const checks = [];
const exceptions = [];
const check = (condition, name, detail = '') => {
  assert.ok(condition, `${name}${detail ? `: ${detail}` : ''}`);
  checks.push(name);
};
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
let ws;
let nextId = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolveSend, reject) => {
  const id = ++nextId;
  pending.set(id, { resolveSend, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
};
async function waitFor(expression, label, tries = 300) {
  for (let index = 0; index < tries; index++) {
    if (await evaluate(expression)) return;
    await delay(50);
  }
  const state = await evaluate(`({ view: document.body.dataset.view, text: document.body.innerText.slice(0, 240) })`);
  throw new Error(`Timed out: ${label}: ${JSON.stringify(state)} exceptions=${exceptions.join(';')}`);
}
async function click(selector) {
  const clicked = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    el.click();
    return true;
  })()`);
  assert.ok(clicked, `Missing click target ${selector}`);
  await delay(120);
}
async function setValue(selector, value, eventName = 'input') {
  await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event(${JSON.stringify(eventName)}, { bubbles: true }));
  })()`);
}

try {
  const endpoint = await new Promise((resolveEndpoint, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error('Chrome debug endpoint timeout')), 15000);
    browser.stderr.on('data', chunk => {
      text += chunk.toString();
      const match = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolveEndpoint(match[1]); }
    });
    browser.on('error', reject);
  });
  const targets = await (await fetch(`${endpoint.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '')}/json/list`)).json();
  const page = targets.find(target => target.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolveOpen, rejectOpen) => { ws.onopen = resolveOpen; ws.onerror = rejectOpen; });
  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const item = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) item.reject(new Error(message.error.message));
      else item.resolveSend(message.result);
    } else if (message.method === 'Runtime.exceptionThrown') {
      exceptions.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('DOM.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: base });
  await waitFor(`document.body.dataset.view === 'command' && !document.querySelector('[data-exam-level="CET4"]')?.disabled`, 'app ready');
  await evaluate('localStorage.clear()');
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.body.dataset.view === 'command' && !document.getElementById('stationSwitcherPop').hidden`, 'first visit level prompt');
  await click('#stationSwitcherPop [data-exam-level="CET4"]');
  await waitFor(`document.body.dataset.view === 'command'`, 'reading center');

  await click('#commandContinue');
  await waitFor(`document.body.dataset.view === 'drill' && Boolean(document.querySelector('#labStage .opt-btn'))`, 'reading practice starts');
  await click('#labStage .opt-btn');
  await click('#labStage [data-act="sent"]');
  await click('#labStage [data-act="submit"]');
  await waitFor(`Boolean(document.querySelector('[data-act="reanswer"]'))`, 'reading hint');
  await click('[data-act="reanswer"]');
  await click('#labStage [data-key="B"]');
  await click('#labStage [data-act="submit"]');
  await waitFor(`document.getElementById('labStage').innerText.includes('范围扩大')`, 'reading diagnosis');
  await click('[data-act="transfer"]');
  await waitFor(`document.getElementById('labStage').innerText.includes('咖啡与睡眠')`, 'reading transfer');
  await click('#labStage [data-key="B"]');
  await click('#labStage [data-sid="s2"]');
  await click('#labStage [data-act="submit-transfer"]');
  await waitFor(`document.querySelectorAll('.log-row').length >= 2 || document.getElementById('labStage').innerText.includes('同类题')`, 'transfer submitted');
  const readingRecords = await evaluate(`Object.keys(localStorage).filter(key => key.startsWith('cet.command.history.v1.')).length`);
  check(readingRecords === 2, 'reading practice and transfer persist exactly two history records', String(readingRecords));

  await click('#tab-command');
  await click('[data-reading-tool]');
  await waitFor(`document.getElementById('view-reading').classList.contains('active')`, 'reading tool');
  await click('#toolSampleBtn');
  await waitFor(`document.getElementById('toolInput').value.length > 100`, 'reading sample loaded');
  await click('#toolTransBtn');
  await waitFor(`document.getElementById('tool-body-translation').innerText.trim().length > 30`, 'translation result');
  check(await evaluate(`document.getElementById('tool-body-translation').innerText.includes('许多学生')`), 'reading tool returns translation');
  await click('#toolClearBtn');
  const documentNode = await send('DOM.getDocument', { depth: 1 });
  const scanNode = await send('DOM.querySelector', { nodeId: documentNode.root.nodeId, selector: '#toolScanFile' });
  await send('DOM.setFileInputFiles', { nodeId: scanNode.nodeId, files: [scanFile] });
  await waitFor(`document.getElementById('toolInput').value.includes('online learning') && !document.getElementById('toolScanStatus').hidden`, 'photo scan import');
  check(await evaluate(`document.getElementById('toolScanStatus').innerText.includes('识别完成')`), 'reading tool imports text from a photo');
  check(exceptions.length === 0, 'reading flow has no runtime exceptions', exceptions.join('; '));

  await click('#tab-estimator');
  await waitFor(`document.getElementById('view-estimator').classList.contains('active')`, 'estimator');
  await evaluate(`[...document.querySelectorAll('#est-listeningFields input, #est-readingFields input')].forEach(input => { input.value = input.max; input.dispatchEvent(new Event('input', { bubbles: true })); })`);
  await click('#est-estimateBtn');
  await waitFor(`document.getElementById('est-overviewCard').classList.contains('show')`, 'estimate result');
  check(await evaluate(`Number(document.getElementById('est-totalScore').textContent) > 0`), 'estimator computes a total score');
  await click('#est-recommendBtn');
  await waitFor(`document.getElementById('est-recommendCard').classList.contains('show') && document.getElementById('est-recommendBody').innerText.trim().length > 60`, 'recommendation');
  check(await evaluate(`document.getElementById('est-recommendBody').innerText.includes('听力') && document.getElementById('est-recommendBody').innerText.includes('阅读')`), 'recommendation is grounded in the estimate');
  check(exceptions.length === 0, 'estimator flow has no runtime exceptions', exceptions.join('; '));

  await click('#tab-writing');
  await waitFor(`document.body.dataset.view === 'writing' && Boolean(document.getElementById('stationWritingText'))`, 'writing station');
  await setValue('#stationWritingText', 'In cities, environment pollutions is become a serious problem. Many peoples think they can built cleaner neighbourhoods, but they need clearer rules and practical examples.');
  await click('#stationWritingGrade');
  await waitFor(`!document.getElementById('stationWritingReview').hidden && document.getElementById('stationWritingReview').innerText.includes('11 / 15')`, 'writing feedback');
  check(await evaluate(`document.querySelectorAll('#writingDashboard .log-row').length >= 1 && document.querySelectorAll('#writingDashboard .monitor-row').length >= 2`), 'writing feedback updates dashboard logs and errors');
  check(exceptions.length === 0, 'writing flow has no runtime exceptions', exceptions.join('; '));

  await click('#tab-listening');
  await waitFor(`document.body.dataset.view === 'listening' && Boolean(document.getElementById('listeningKey'))`, 'listening station');
  check(await evaluate(`document.getElementById('listeningAudio').getAttribute('src')?.includes('audio') && document.getElementById('listeningPaper').href.endsWith('.pdf')`), 'listening station mounts audio and paper resources');
  await setValue('#listeningKey', 'A'.repeat(25));
  await evaluate(`(() => {
    const selects = [...document.querySelectorAll('#listeningChoices select')];
    selects.forEach((select, index) => {
      select.value = index === 24 ? 'B' : 'A';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  })()`);
  await evaluate(`document.getElementById('listeningForm').requestSubmit()`);
  await waitFor(`!document.getElementById('listeningReview').hidden && document.getElementById('listeningReview').innerText.includes('24 / 25')`, 'listening score');
  await evaluate(`(() => {
    const select = document.querySelector('#listeningReview [data-listening-cause]');
    select.value = '0';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const saved = JSON.parse(localStorage.getItem('cet.station.listening.CET4'));
    const latest = saved.recent.find(entry => entry.reviewKey);
    return latest?.causes?.includes('0') || false;
  })()`);
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .log-row').length >= 1`), 'listening submission updates dashboard logs');
  check(await evaluate(`(() => { const saved = JSON.parse(localStorage.getItem('cet.station.listening.CET4')); return saved.recent.some(entry => entry.causes?.includes('0')); })()`), 'listening review cause is saved');
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .log-row').length === 1`), 'listening submission records exactly once');

  await click('#tab-writing');
  check(await evaluate(`document.getElementById('stationWritingText').value.includes('environment pollutions')`), 'writing draft survives tab switches');
  await click('#tab-estimator');
  check(await evaluate(`(() => { const input = document.querySelector('#est-listeningFields input'); return input.value === input.max; })()`), 'estimator input survives tab switches');

  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.body.dataset.view === 'command' && document.getElementById('stationSwitcherPop').hidden && document.querySelectorAll('.log-row').length >= 2`, 'reload persistence');
  check(await evaluate(`document.querySelectorAll('.log-row').length === 2`), 'reading history survives refresh');
  await click('#tab-writing');
  await waitFor(`document.querySelectorAll('#writingDashboard .log-row').length === 1`, 'writing history after reload');
  check(await evaluate(`document.getElementById('stationWritingText').value.includes('environment pollutions')`), 'writing draft survives refresh');
  await click('#tab-listening');
  await waitFor(`document.querySelectorAll('#listeningDashboard .log-row').length === 1`, 'listening history after reload');
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .log-row').length === 1`), 'listening history survives refresh');
  check(exceptions.length === 0, 'listening flow has no runtime exceptions', exceptions.join('; '));

  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, exceptions }, null, 2));
} finally {
  ws?.close();
  browser.kill();
  await delay(150);
  rmSync(profile, { recursive: true, force: true });
}

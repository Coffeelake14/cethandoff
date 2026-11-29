import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const base = process.env.CET_TEST_BASE || 'http://127.0.0.1:4318';
const chrome = process.env.CET_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const outDir = resolve('dev/acceptance');
const profile = mkdtempSync(join(tmpdir(), 'cet-stations-acceptance-'));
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
async function waitFor(expression, label) {
  for (let index = 0; index < 250; index++) {
    if (await evaluate(expression)) return;
    await delay(40);
  }
  const detail = await evaluate(`({
    view: document.body.dataset.view,
    nodes: document.querySelectorAll('#writingDashboard .graph-node').length,
    listeningNodes: document.querySelectorAll('#listeningDashboard .graph-node').length,
    dash: Boolean(document.getElementById('writingDashboard')),
    body: document.body.innerText.slice(0, 180),
  })`);
  throw new Error(`Timed out: ${label}: ${JSON.stringify(detail)} exceptions=${exceptions.join(';')}`);
}
async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await delay(300);
}
async function click(selector) {
  await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) el.scrollIntoView({block:'center', inline:'center', behavior:'instant'}); })()`);
  await delay(80);
  const point = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
  assert.ok(point, `Missing click target ${selector}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  await delay(120);
}
async function screenshot(name) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const path = join(outDir, name);
  writeFileSync(path, Buffer.from(shot.data, 'base64'));
  return path;
}

const now = Date.now();
const writingHistory = [
  { score: 12, detail: '新生是否应该参加同伴辅导？', errors: ['grammar', 'word_choice'], metrics: { wordRange: true, timed: true, relevance: true, revised: false }, at: now - 3_600_000 },
  { score: 10, detail: '新生是否应该参加同伴辅导？', errors: ['grammar'], metrics: { wordRange: true, timed: false, relevance: true, revised: true }, at: now - 7_200_000 },
  { score: 8, detail: '怎样让小组作业的评分更公平？', errors: ['collocation', 'coherence'], metrics: { wordRange: false, timed: true, relevance: false, revised: true }, at: now - 10_800_000 },
];
const listeningHistory = [
  { score: 20, detail: 'CET-4 听力套题 1', errors: ['没听清语音'], metrics: { answered: 25, complete: true, reviewed: true }, at: now - 2_400_000 },
  { score: 17, detail: 'CET-4 听力套题 2', errors: ['同义改写', '数字或细节'], metrics: { answered: 24, complete: false, reviewed: false }, at: now - 5_400_000 },
  { score: 22, detail: 'CET-4 听力套题 3', errors: [], metrics: { answered: 25, complete: true, reviewed: true }, at: now - 8_400_000 },
];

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
      const details = message.params.exceptionDetails;
      exceptions.push(details.exception?.description || details.text);
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await setViewport(1366, 900);
  await send('Page.navigate', { url: base });
  await waitFor(`!document.querySelector('[data-exam-level="CET4"]')?.disabled`, 'app startup');
  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('cet.station.history.writing.CET4', ${JSON.stringify(JSON.stringify(writingHistory))});
    localStorage.setItem('cet.station.history.listening.CET4', ${JSON.stringify(JSON.stringify(listeningHistory))});
  })()`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.body.dataset.view === 'command' && !document.querySelector('[data-exam-level="CET4"]')?.disabled`, 'default reading center');
  check(await evaluate(`document.getElementById('stationSwitcherLabel').textContent === '选择：CET-4/CET-6'`), 'level picker keeps the requested label');
  check(await evaluate(`document.querySelector('.brand h1').textContent.trim() === '四六级备考作战中心' && !document.querySelector('.brand .logo')`), 'brand drops the logo and uses the new title');
  check(await evaluate(`!document.getElementById('stationSwitcherPop').hidden && !document.getElementById('stationCenters')`), 'first visit auto-opens a level-only bubble');
  await click('#stationSwitcherPop [data-exam-level="CET4"]');
  await waitFor(`document.getElementById('stationSwitcherPop').hidden`, 'first level choice');
  check(await evaluate(`(() => {
    const visible = [...document.querySelectorAll('#studyTabs .tab')].filter(tab => tab.getClientRects().length);
    return visible.map(tab => tab.innerText.trim()).join('|') === '阅读作战中心|写作作战中心|听力作战中心|参考估分';
  })()`), 'top tabs put writing and listening centers after reading');
  check(await evaluate(`!document.getElementById('readingSubnav').hidden && document.querySelectorAll('#readingSubnav button').length === 4`), 'reading center owns the secondary navigation');
  check(await evaluate(`getComputedStyle(document.querySelector('#commandRadar .radar-chart'), '::before').display === 'none' && getComputedStyle(document.querySelector('#commandRadar .radar-shape')).animationName === 'none' && getComputedStyle(document.querySelector('#commandRadar .radar-floor')).display === 'none'`), 'radar has no scan or breathing effect');

  const readingCenterShot = await screenshot('reading-center.png');

  await click('[data-reading-tool]');
  await waitFor(`document.getElementById('view-reading').classList.contains('active')`, 'reading tool embedded');
  check(await evaluate(`document.body.dataset.view === 'reading' && !document.getElementById('readingSubnav').hidden && document.getElementById('tab-reading').hidden && document.getElementById('tab-command').getAttribute('aria-selected') === 'true'`), 'reading tool opens under the reading center navigation');
  const toolTab = await evaluate(`(() => { const b=document.querySelector('[data-reading-tool]'); const s=getComputedStyle(b); return {text:b.innerText.trim(), color:s.color, bg:s.backgroundColor, pressed:b.getAttribute('aria-pressed'), w:b.getBoundingClientRect().width}; })()`);
  check(toolTab.text === '阅读工具' && toolTab.pressed === 'true' && toolTab.bg !== 'rgba(0, 0, 0, 0)', 'reading tool tab keeps its active styling', JSON.stringify(toolTab));
  const readingToolShot = await screenshot('reading-tool.png');
  await click('[data-reading-drill="careful"]');
  await waitFor(`document.getElementById('view-command').classList.contains('active')`, 'reading center restored');
  check(await evaluate(`document.querySelector('[data-reading-drill="careful"]').getAttribute('aria-pressed') === 'true'`), 'reading mode returns to the command center');

  await click('#tab-writing');
  await waitFor(`document.body.dataset.view === 'writing' && document.querySelectorAll('#writingDashboard .graph-node').length === 9`, 'writing dashboard');

  check(await evaluate(`document.querySelectorAll('#writingDashboard .radar-item').length === 5`), 'writing radar has five axes');
  check(await evaluate(`(() => {
    const items = [...document.querySelectorAll('#writingDashboard .radar-item')];
    const value = label => items.find(item => item.querySelector('.radar-item-label').textContent === label)?.querySelector('.radar-item-value').textContent;
    return value('均分') === '10/15' && value('字数达标') === '2/3' && value('修改闭环') === '2/3';
  })()`), 'writing radar reflects stored records');
  check(await evaluate(`document.querySelectorAll('#writingDashboard .monitor-row').length === 4 && document.querySelector('#writingDashboard .monitor-row[data-sd-node="grammar"] .monitor-count').textContent === '2'`), 'writing monitor groups error types');
  check(await evaluate(`document.querySelectorAll('#writingDashboard .log-row').length === 3`), 'writing log lists stored records');
  const writingDeck = await evaluate(`document.querySelectorAll('#writingDashboard .machine-deck').length`);
  check(writingDeck === 4, 'writing topology renders four 3D decks');
  check(await evaluate(`document.querySelectorAll('#writingDashboard .orbit-mesh-front, #writingDashboard .orbit-mesh-back, #writingDashboard .gimbal-segment, #writingDashboard .orbit-sweep').length >= 7`), 'writing topology renders the reading-style wire sphere and gimbal');
  await click('#writingDashboard [data-sd-node="grammar"]');
  check(await evaluate(`document.querySelector('#writingDashboard [data-sd-node="grammar"]').getAttribute('aria-pressed') === 'true' && document.querySelector('#writingDashboard [data-sd-detail]').innerText.includes('语法')`), 'writing node selection updates detail');
  const dragInfo = await evaluate(`(() => {
    const node = document.querySelector('#writingDashboard [data-sd-node="spelling"]');
    const viewport = document.querySelector('#writingDashboard [data-sd-viewport]');
    const r = viewport.getBoundingClientRect();
    return {
      x: r.left + 20, y: r.top + 20,
      style: node.style.cssText,
      deck: viewport.querySelector('.deck-glass .deck-top')?.getAttribute('points'),
    };
  })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragInfo.x, y: dragInfo.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragInfo.x, y: dragInfo.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragInfo.x + 90, y: dragInfo.y + 24, button: 'left' });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragInfo.x + 90, y: dragInfo.y + 24, button: 'left', clickCount: 1 });
  await delay(220);
  const dragMoved = await evaluate(`(() => {
    const node = document.querySelector('#writingDashboard [data-sd-node="spelling"]');
    const viewport = document.querySelector('#writingDashboard [data-sd-viewport]');
    return {
      style: node.style.cssText,
      deck: viewport.querySelector('.deck-glass .deck-top')?.getAttribute('points'),
    };
  })()`);
  check(dragMoved.style !== dragInfo.style && dragMoved.deck !== dragInfo.deck, 'writing 3D topology rotates with drag', JSON.stringify({ dragInfo, dragMoved }));
  check(await evaluate(`[...document.querySelectorAll('#writingDashboard .graph-node')].filter(node => node.getClientRects().length).length === 9`), 'desktop writing topology shows every error node');
  const writingShot = await screenshot('station-writing.png');

  await click('#tab-listening');
  await waitFor(`document.body.dataset.view === 'listening' && document.querySelectorAll('#listeningDashboard .graph-node').length === 6`, 'listening dashboard');
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .radar-item').length === 5`), 'listening radar has five axes');
  check(await evaluate(`(() => {
    const items = [...document.querySelectorAll('#listeningDashboard .radar-item')];
    const value = label => items.find(item => item.querySelector('.radar-item-label').textContent === label)?.querySelector('.radar-item-value').textContent;
    return value('正确率') === '20/25' && value('完整交卷') === '2/3' && value('复盘完成') === '2/3';
  })()`), 'listening radar reflects stored records');
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .monitor-row').length === 3`), 'listening monitor groups causes');
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .log-row').length === 3`), 'listening log lists records');
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .machine-deck').length === 4`), 'listening topology renders four 3D decks');
  check(await evaluate(`document.querySelectorAll('#listeningDashboard .orbit-mesh-front, #listeningDashboard .orbit-mesh-back, #listeningDashboard .gimbal-segment, #listeningDashboard .orbit-sweep').length >= 7`), 'listening topology renders the reading-style wire sphere and gimbal');
  await click('#listeningDashboard [data-sd-node="voice"]');
  check(await evaluate(`document.querySelector('#listeningDashboard [data-sd-detail]').innerText.includes('没听清语音')`), 'listening node selection updates detail');
  const listeningShot = await screenshot('station-listening.png');

  await setViewport(390, 844);
  await evaluate('scrollTo(0,0)');
  await delay(300);
  check(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), 'station dashboards have no 390px horizontal overflow');
  check(await evaluate(`document.querySelector('#listeningDashboard [data-sd-viewport]').getBoundingClientRect().height >= 315`), '390px listening topology keeps working height');
  check(await evaluate(`[...document.querySelectorAll('#listeningDashboard .graph-node')].filter(node => node.getClientRects().length).length === 4`), '390px listening topology shows core and three main causes');
  const mobileShot = await screenshot('station-mobile.png');

  await click('#stationSwitcherBtn');
  await waitFor(`!document.getElementById('stationSwitcherPop').hidden`, 'bubble again');
  const switcherShot = await screenshot('station-switcher.png');
  await click('#stationSwitcherPop [data-exam-level="CET6"]');
  await waitFor(`document.body.dataset.view === 'listening' && document.querySelector('#stationLevels [data-exam-level="CET6"]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#listeningDashboard .radar-item.is-empty').length === 5`, 'CET6 listening dashboard');
  check(await evaluate(`document.querySelector('#stationLevels [data-exam-level="CET6"]').getAttribute('aria-pressed') === 'true' && document.body.dataset.view === 'listening'`), 'level switch stays in the current center');
  await click('#tab-command');
  await waitFor(`document.body.dataset.view === 'command'`, 'mobile reading center');
  check(await evaluate(`document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#readingSubnav button')].filter(button => button.getClientRects().length).length === 4`), '390px reading sub-navigation keeps four reachable entries');
  check(exceptions.length === 0, 'no browser runtime exceptions', exceptions.join('; '));

  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, writingShot, listeningShot, mobileShot, readingCenterShot, readingToolShot, switcherShot, exceptions }, null, 2));
} finally {
  ws?.close();
  browser.kill();
  await delay(150);
  rmSync(profile, { recursive: true, force: true });
}

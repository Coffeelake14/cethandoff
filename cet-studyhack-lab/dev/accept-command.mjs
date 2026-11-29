// Visual composition reference (layout only, no code reuse):
// cet-studyhack-command-edition/dev/acceptance/command-layers.png
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const base = process.env.CET_TEST_BASE || 'http://127.0.0.1:4318';
const outDir = resolve(process.env.CET_TEST_OUTPUT || 'dev/acceptance');
const chrome = process.env.CET_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = mkdtempSync(join(tmpdir(), 'cet-command-acceptance-'));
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
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
async function waitFor(expression, label) {
  for (let i = 0; i < 250; i++) {
    if (await evaluate(expression)) return;
    await delay(40);
  }
  const detail = await evaluate(`({url:location.href,ready:document.readyState,nodes:document.querySelectorAll('.graph-node').length,body:document.body?.innerText.slice(0,200)})`);
  throw new Error(`Timed out: ${label}: ${JSON.stringify(detail)} exceptions=${exceptions.join(';')}`);
}
async function navigate() {
  await send('Page.navigate', { url: base });
  await waitFor(`document.readyState === 'complete' && document.getElementById('stationStartup')?.hidden && !document.getElementById('stationEntry').hidden`, 'app ready');
}
async function setViewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
  await delay(300);
}
async function click(selector) {
  await delay(100);
  await evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = nodes.find(node => node.getClientRects().length) || nodes[0];
    if (el) el.scrollIntoView({block:'center', inline:'center', behavior:'instant'});
  })()`);
  await delay(60);
  const point = await evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const el = nodes.find(node => node.getClientRects().length) || nodes[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};
  })()`);
  assert.ok(point, `Missing click target ${selector}`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  await delay(50);
}
async function key(keyName, code, keyCode) {
  const text = keyName === 'Enter' ? '\r' : undefined;
  const textFields = text ? { text, unmodifiedText: text } : {};
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, ...textFields });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  await delay(50);
}
async function screenshot(name, fullPage = false) {
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage });
  const path = join(outDir, name);
  writeFileSync(path, Buffer.from(shot.data, 'base64'));
  return path;
}
async function screenshotClip(selector, name) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center', inline:'center', behavior:'instant'})`);
  await delay(320);
  const rect = await evaluate(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height };
  })()`);
  const shot = await send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
    clip: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1 },
  });
  const path = join(outDir, name);
  writeFileSync(path, Buffer.from(shot.data, 'base64'));
  return path;
}
const historyCount = () => evaluate(`Object.keys(localStorage).filter(k => k.startsWith('cet.command.history.v1.')).length`);
const metrics = () => evaluate(`[...document.querySelectorAll('.metric')].map(el => el.innerText.replace(/\\s+/g,' ').trim())`);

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
      exceptions.push(message.params.exceptionDetails.text);
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await setViewport(1920, 1080);
  await send('Page.navigate', { url: pathToFileURL(resolve('web/index.html')).href });
  await waitFor(`location.protocol === 'file:' && document.getElementById('stationOpenLocal')?.hidden === false`, 'direct file startup help');
  check(await evaluate(`document.getElementById('stationLevels').hidden && document.getElementById('stationOpenLocal').href === 'http://127.0.0.1:4318/'`), 'direct file opening offers the working local entry without inert buttons');
  await navigate();
  await evaluate('localStorage.clear()');
  await navigate();

  check(await evaluate(`document.body.dataset.view === 'entry' && !document.getElementById('stationLevels').hidden`), 'first visit starts at exam level selection');
  await click('[data-exam-level=CET4]');
  check(await evaluate(`document.getElementById('stationLevels').hidden && !document.getElementById('stationCenters').hidden`), 'exam selection opens the station chooser');
  await click('[data-station=command]');
  await waitFor(`document.querySelectorAll('.graph-node').length === 13`, 'command graph ready');
  check(await evaluate(`document.body.dataset.view === 'command'`), 'reading station opens after selection');
  check(await evaluate(`getComputedStyle(document.body).backgroundColor === 'rgb(20, 23, 26)' && getComputedStyle(document.querySelector('.command-console')).backgroundColor === 'rgb(29, 33, 38)'`), 'command center uses graphite mission surface');
  check(await evaluate(`getComputedStyle(document.querySelector('.command-primary')).backgroundColor === 'rgb(111, 227, 192)'`), 'command primary key uses mint accent');
  check(await evaluate(`[...document.querySelectorAll('.tabnav .tab:not([hidden])')].map(el => el.id).join() === 'tab-command,tab-reading,tab-estimator,tab-writing,tab-listening' && document.querySelector('.tabnav').getClientRects().length > 0`), 'command center shows station and learning tabs');
  check(await evaluate(`(() => {
    const items = [...document.querySelectorAll('#commandRadar .radar-item')];
    return items.length === 5 && items.every(el => el.classList.contains('is-empty') && el.querySelector('.radar-item-value').textContent === '—' && el.querySelector('.radar-item-note').textContent === '无样本');
  })()`), 'empty radar separates no-sample axes');
  check(await evaluate(`document.querySelector('.command-performance').contains(document.getElementById('commandRadar'))`), 'radar lives in the left performance column');
  check(await evaluate(`(() => {
    const details = document.querySelector('.performance-stats');
    return details.open && details.contains(document.getElementById('commandMetrics')) && document.getElementById('commandMetrics').getClientRects().length > 0;
  })()`), 'performance stats stay collapsible and open by default');
  await click('.performance-stats summary');
  check(await evaluate(`!document.querySelector('.performance-stats').open`), 'performance stats collapse');
  await click('.performance-stats summary');
  check(await evaluate(`document.querySelector('.performance-stats').open`), 'performance stats reopen');
  check(await evaluate(`(() => {
    const labels = [...document.querySelectorAll('#graphNodes .node-label')].map(el => el.textContent);
    return labels.some(text => text.startsWith('阅读')) && labels.some(text => text.startsWith('听力'))
      && labels.some(text => text.startsWith('写作')) && labels.some(text => text.startsWith('翻译'))
      && !labels.some(text => /^(reading|listening|writing|translation)/.test(text));
  })()`), 'module node labels render in Chinese');
  check(await evaluate(`document.querySelectorAll('.machine-deck').length === 4 && document.querySelectorAll('.machine-deck .deck-wall').length > 0 && document.querySelectorAll('.machine-deck .deck-top').length === 4`), 'sandbox renders four decks with solid side walls');
  check((await metrics()).every(text => text.includes('—') && text.includes('待练习')), 'zero metrics show pending');
  check(await evaluate(`document.getElementById('commandLogs').innerText.includes('暂无练习记录')`), 'empty log state');
  check(await evaluate(`document.getElementById('commandMonitor').innerText.includes('完成一道阅读练习后')`), 'empty monitor state');
  check(await evaluate(`document.querySelectorAll('#graphNodes .graph-node').length === 13`), 'real error graph nodes');
  const desktopGraph = await evaluate(`(() => {
    const v = document.getElementById('graphViewport').getBoundingClientRect();
    const items = [...document.querySelectorAll('#graphNodes .graph-node')].filter(el => el.getClientRects().length).map(el => {
      const b = el.getBoundingClientRect();
      const l = el.querySelector('.node-label').getBoundingClientRect();
      return { id: el.dataset.node, left: Math.min(b.left,l.left), right: Math.max(b.right,l.right), top: Math.min(b.top,l.top), bottom: Math.max(b.bottom,l.bottom) };
    });
    return { viewport: { left: v.left, right: v.right, top: v.top, bottom: v.bottom }, items };
  })()`);
  check(desktopGraph.items.length === 13 && desktopGraph.items.every(item => item.left >= desktopGraph.viewport.left - 1 && item.right <= desktopGraph.viewport.right + 1 && item.top >= desktopGraph.viewport.top - 1 && item.bottom <= desktopGraph.viewport.bottom + 1), '1920 graph nodes and labels fit viewport', JSON.stringify(desktopGraph));
  await click('#tab-reading');
  check(await evaluate(`document.body.dataset.view === 'reading' && document.activeElement.id === 'tab-reading'`), 'reading tab opens learning view with focus');
  check(await evaluate(`document.getElementById('tab-reading').getClientRects().length > 0 && document.getElementById('tab-estimator').getClientRects().length > 0 && document.getElementById('tab-command').innerText.includes('作战中心')`), 'learning tabs stay visible beside command tab');
  const learningShot = await screenshot('learning-desktop.png');
  await click('#tab-command');
  check(await evaluate(`document.body.dataset.view === 'command' && document.querySelector('.tabnav').getClientRects().length > 0`), 'command tab returns to command center');
  await click('[data-node="scope_expansion"]');
  check(await evaluate(`document.querySelector('#graphNodes [data-node=scope_expansion]').getAttribute('aria-pressed') === 'true'`), 'node selection works');
  check(await evaluate(`document.getElementById('commandNodeDetail').innerText.includes('屏幕阅读真的更差吗？')`), 'preset mapping appears');
  check(await evaluate(`document.getElementById('commandNodeDetail').querySelectorAll('.node-train').length === 1 && document.querySelectorAll('#commandContinue').length === 1`), 'preset keeps one goal-specific entry beside toolbar CTA');
  await click('[data-node="reading"]');
  check(await evaluate(`document.getElementById('commandNodeDetail').querySelectorAll('.node-train').length === 0`), 'generic node detail no longer duplicates practice entry');
  await click('[data-node="scope_expansion"]');
  await click('#commandNodeDetail [data-action="train"]');
  check(await evaluate(`document.body.dataset.view === 'drill' && document.activeElement.id === 'labStage' && JSON.parse(localStorage.getItem('cet.lab.v1')).presetId === 'screen-reading'`), 'training directly opens and focuses matching question');

  await click('[data-key="A"]');
  await click('[data-sid="s5"]');
  await click('[data-act="submit"]');
  check(await evaluate(`JSON.parse(localStorage.getItem('cet.lab.v1')).screen === 'hint'`), 'first answer reaches hint');
  check(await historyCount() === 0, 'hint does not record history');
  await click('#tab-command');
  check(await historyCount() === 0, 'tab switching at hint does not record');
  await click('#commandContinue');
  check(await evaluate(`document.body.dataset.view === 'drill' && document.activeElement.id === 'labStage'`), 'continue restores training and focus');
  check(await evaluate(`Boolean(document.querySelector('.hint-text'))`), 'return preserves hint stage');

  await click('[data-act="reanswer"]');
  await click('[data-key="B"]');
  check(await evaluate(`document.querySelector('[data-sid=s5]').getAttribute('aria-pressed') === 'true'`), 'reanswer preserves selected evidence');
  await click('[data-act="submit"]');
  check(await evaluate(`document.getElementById('labStage').innerText.includes('范围扩大')`), 'public diagnosis shows scope expansion');
  check(await historyCount() === 1, 'main result records exactly once');
  await click('#tab-command');
  await waitFor(`document.querySelector('[data-node=scope_expansion].record-flash') && document.querySelector('[data-link=scope_expansion].is-pulsing')`, 'first record feedback');
  check(await evaluate(`document.querySelector('[data-node=scope_expansion]').getAttribute('aria-pressed') === 'true' && document.querySelector('.monitor-row.record-flash') && document.querySelector('.log-row.record-flash')`), 'first record locks node, monitor and log');
  check(JSON.stringify(await metrics()) === JSON.stringify([
    '首答正确 0/1 可判断主练习 · 样本 1',
    '首答证据对齐 1/1 可核对证据 · 样本 1',
    '重答修正 1/1 首答错误且已重答 · 样本 1',
    '同类题答对且依据对齐 — 待练习',
  ]), 'main result metrics match acceptance path');
  check(await evaluate(`(() => {
    const items = [...document.querySelectorAll('#commandRadar .radar-item')];
    const item = label => items.find(el => el.querySelector('.radar-item-label').textContent === label);
    return item('首答').querySelector('.radar-item-value').textContent === '0/1' && item('首答').className.includes('is-zero')
      && item('重答').querySelector('.radar-item-value').textContent === '1/1' && !item('重答').className.includes('is-zero')
      && item('同类答题').querySelector('.radar-item-value').textContent === '—' && item('同类答题').classList.contains('is-empty');
  })()`), 'radar distinguishes zero score from no samples');
  check(await evaluate(`document.querySelector('.monitor-count').textContent === '1' && document.querySelectorAll('.log-row').length === 1`), 'monitor and log update together');
  await delay(950);
  await click('#tab-reading');
  await click('#tab-command');
  check(await evaluate(`!document.querySelector('.record-flash') && !document.querySelector('.is-pulsing')`), 'first record feedback plays only once');

  await setViewport(1920, 1080);
  await evaluate('scrollTo(0,0)');
  await click('#graphReset');
  await delay(500);
  check(await evaluate(`getComputedStyle(document.querySelector('.command-grid')).gridTemplateColumns.split(' ').length === 3`), 'desktop uses three columns');
  const firstScreen = await evaluate(`(() => {
    const radar = document.getElementById('commandRadar').getBoundingClientRect();
    const panel = document.querySelector('.command-performance').getBoundingClientRect();
    return { h: innerHeight, top: radar.top, bottom: radar.bottom, left: radar.left, width: radar.width, panelWidth: panel.width };
  })()`);
  check(firstScreen.top > 0 && firstScreen.bottom < firstScreen.h && firstScreen.width >= firstScreen.panelWidth - 30, '1366 first screen shows radar in left column', JSON.stringify(firstScreen));
  const wideShot = await screenshot('command-wide.png');
  await setViewport(1366, 768);
  await evaluate('scrollTo(0,0)');
  await delay(500);
  const compactRects = await evaluate(`(() => {
    const rect = s => { const r=document.querySelector(s).getBoundingClientRect(); return {top:r.top,bottom:r.bottom,height:r.height,left:r.left,right:r.right}; };
    return {h:innerHeight, primary:rect('#commandContinue'), graph:rect('.command-graph-panel'), viewport:rect('.graph-viewport'), detail:rect('.node-detail'), returnButton:rect('#tab-reading'), train:[...document.querySelectorAll('.node-train')].map(el=>({text:el.innerText,bottom:el.getBoundingClientRect().bottom,visible:Boolean(el.getClientRects().length)}))};
  })()`);
  check(compactRects.primary.height >= 44 && compactRects.primary.height <= 48 && compactRects.primary.bottom < compactRects.h, '1366 main action is compact and above fold', JSON.stringify(compactRects));
  check(compactRects.returnButton.bottom < compactRects.h && compactRects.graph.bottom < compactRects.h && compactRects.viewport.height >= 420, '1366 shows complete graph, main action and mode switch', JSON.stringify(compactRects));
  const compactGraph = await evaluate(`(() => {
    const v = document.getElementById('graphViewport').getBoundingClientRect();
    const items = [...document.querySelectorAll('#graphNodes .graph-node')].filter(el => el.getClientRects().length).map(el => {
      const b = el.getBoundingClientRect(); const l = el.querySelector('.node-label').getBoundingClientRect();
      return { id: el.dataset.node, left: Math.min(b.left,l.left), right: Math.max(b.right,l.right), top: Math.min(b.top,l.top), bottom: Math.max(b.bottom,l.bottom) };
    });
    return { viewport: { left: v.left, right: v.right, top: v.top, bottom: v.bottom }, items };
  })()`);
  check(compactGraph.items.length === 13 && compactGraph.items.every(item => item.left >= compactGraph.viewport.left - 1 && item.right <= compactGraph.viewport.right + 1 && item.top >= compactGraph.viewport.top - 1 && item.bottom <= compactGraph.viewport.bottom + 1), '1366 graph nodes and labels fit viewport', JSON.stringify(compactGraph));
  const desktopShot = await screenshot('command-desktop.png');

  await click('#commandContinue');
  await click('[data-act="transfer"]');
  check(await evaluate(`document.getElementById('labStage').innerText.includes('咖啡与睡眠')`), 'transfer opens expected item');
  await click('[data-key="B"]');
  await click('[data-sid="s2"]');
  await click('[data-act="submit-transfer"]');
  check(await historyCount() === 2, 'transfer adds one independent record');
  await click('#tab-command');
  check((await metrics())[3].includes('1/1'), 'transfer metric is 1/1');
  check(await evaluate(`(() => {
    const items = [...document.querySelectorAll('#commandRadar .radar-item')];
    const value = label => items.find(el => el.querySelector('.radar-item-label').textContent === label)?.querySelector('.radar-item-value').textContent;
    return value('同类答题') === '1/1' && value('同类依据') === '1/1';
  })()`), 'radar transfer answer and evidence axes update');
  check(await evaluate(`document.querySelectorAll('.radar-pylon').length === 5 && document.querySelector('.radar-floor') && document.querySelector('.radar-floor-shape')`), 'radar renders extruded 3D pylons and floor');
  check(await evaluate(`document.querySelector('.monitor-count').textContent === '1'`), 'transfer does not inflate main error count');
  await click('#tab-reading');
  await click('[data-act="summary"]');
  await click('#tab-command');
  await click('#tab-reading');
  await click('#tab-command');
  check(await historyCount() === 2, 'summary and tab views do not duplicate records');
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.readyState === 'complete' && !document.getElementById('stationCenters').hidden`, 'reload');
  check(await evaluate(`document.body.dataset.view === 'entry' && !document.getElementById('stationCenters').hidden`), 'refresh preserves the exam level and returns to station choice');
  await click('[data-station=command]');
  await waitFor(`document.querySelectorAll('.graph-node').length === 13`, 'reloaded graph');
  check(await historyCount() === 2, 'refresh does not duplicate records');
  check(await evaluate(`!document.querySelector('.record-flash') && !document.querySelector('.is-pulsing')`), 'refresh does not replay record feedback');

  await click('#tab-reading');
  await click('#tab-estimator');
  await evaluate(`(() => { const input = document.querySelector('#est-listeningFields input'); input.value = '7'; input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await click('#tab-command');
  await click('#tab-estimator');
  check(await evaluate(`document.body.dataset.view === 'estimator' && document.activeElement.id === 'tab-estimator' && document.querySelector('#est-listeningFields input').value === '7'`), 'estimator return preserves input');
  await click('#tab-command');
  await click('#tab-reading');
  await evaluate(`(() => { const input = document.getElementById('toolInput'); input.value = 'Keep this reading draft.'; input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await delay(350);
  await click('#tab-command');
  await click('#tab-reading');
  check(await evaluate(`document.body.dataset.view === 'reading' && !document.getElementById('toolPanel').hidden && document.getElementById('toolInput').value === 'Keep this reading draft.'`), 'reading tool return preserves panel and input');
  check(await evaluate(`getComputedStyle(document.getElementById('instrTool')).display === 'flex' && document.getElementById('toolInput').value === 'Keep this reading draft.'`), 'tech instruments show with reading draft');
  check(await evaluate(`(() => {
    const labTop = getComputedStyle(document.querySelector('.lab-hero')).borderTopColor;
    const estTop = getComputedStyle(document.querySelector('.view-estimator .disclaimer-banner')).borderTopColor;
    const sparkHidden = !document.querySelector('use[href="#i-spark"]');
    return labTop === 'rgb(201, 138, 75)' && estTop === labTop && sparkHidden;
  })()`), 'tech pages share header accent and hide decorative spark icons');

  await click('#tab-command');
  await evaluate(`(() => { const saved = JSON.parse(localStorage.getItem('cet.lab.v1')); delete saved.attemptId; localStorage.setItem('cet.lab.v1', JSON.stringify(saved)); })()`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.readyState === 'complete' && !document.getElementById('stationCenters').hidden`, 'old draft restore');
  await click('[data-station=command]');
  check(await historyCount() === 2, 'old draft restore is read-only');
  check(await evaluate(`JSON.parse(localStorage.getItem('cet.lab.v1')).attemptId == null`), 'old draft keeps missing id until submission');
  await click('#tab-reading');
  await evaluate(`(() => { const saved = JSON.parse(localStorage.getItem('cet.lab.v1')); saved.screen = 'hint'; saved.diagnosis = null; saved.awaiting = true; saved.draft = {choice:'A',evidence:['s5'],confidence:'medium'}; localStorage.setItem('cet.lab.v1', JSON.stringify(saved)); })()`);
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.readyState !== 'loading' && document.querySelector('[data-act=reanswer]')`, 'old hint restore');
  await click('[data-station=command]');
  await click('#commandContinue');
  await click('[data-act="reveal"]');
  check(await historyCount() === 3, 'old draft gets id on real submission');
  check(await evaluate(`/^[a-zA-Z0-9-]{4,80}$/.test(JSON.parse(localStorage.getItem('cet.lab.v1')).attemptId)`), 'old draft receives valid attempt id');
  await click('#tab-command');
  check((await metrics())[2].includes('1/1'), 'new independent round keeps reanswer denominator at one');

  await setViewport(390, 844);
  await evaluate('scrollTo(0,0)');
  await click('#graphReset');
  await delay(350);
  check(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), '390px has no page horizontal overflow');
  check(await evaluate(`document.querySelector('.graph-viewport').getBoundingClientRect().height >= 290 && document.querySelector('.graph-viewport').getBoundingClientRect().height <= 310`), '390 graph keeps compact working height', await evaluate(`JSON.stringify({h: document.querySelector('.graph-viewport').getBoundingClientRect().height, top: document.querySelector('.graph-viewport').getBoundingClientRect().top, innerH: innerHeight, vw: innerWidth, view: document.body.dataset.view})`));
  check(await evaluate(`document.querySelectorAll('#graphNodes .graph-node').length === 13 && [...document.querySelectorAll('#graphNodes .graph-node')].filter(el => el.getClientRects().length).length === 4`), '390 graph shows core and three main causes');
  const mobileGraph = await evaluate(`(() => {
    const v = document.getElementById('graphViewport').getBoundingClientRect();
    const items = [...document.querySelectorAll('#graphNodes .graph-node')].filter(el => el.getClientRects().length).map(el => {
      const b = el.getBoundingClientRect(); const l = el.querySelector('.node-label').getBoundingClientRect();
      return { id: el.dataset.node, left: Math.min(b.left,l.left), right: Math.max(b.right,l.right), top: Math.min(b.top,l.top), bottom: Math.max(b.bottom,l.bottom) };
    });
    return { viewport: { left: v.left, right: v.right, top: v.top, bottom: v.bottom }, ids: items.map(item => item.id).sort(), items };
  })()`);
  check(JSON.stringify(mobileGraph.ids) === JSON.stringify(['attitude_shift','causal_inversion','reading','scope_expansion']) && mobileGraph.items.every(item => item.left >= mobileGraph.viewport.left - 1 && item.right <= mobileGraph.viewport.right + 1 && item.top >= mobileGraph.viewport.top - 1 && item.bottom <= mobileGraph.viewport.bottom + 1), '390 graph labels stay inside viewport', JSON.stringify(mobileGraph));
  check(await evaluate(`document.getElementById('commandMobileNodes').hidden && document.getElementById('commandAllNodes').getAttribute('aria-expanded') === 'false'`), '390 extra causes start collapsed');
  const mobileShot = await screenshot('command-mobile.png');
  check(await evaluate(`(() => {
    const panel = document.querySelector('.command-performance').getBoundingClientRect();
    const radar = document.getElementById('commandRadar').getBoundingClientRect();
    return panel.width > innerWidth * 0.85 && radar.width >= panel.width - 34 && radar.left >= -1 && radar.right <= innerWidth + 1;
  })()`), '390 radar keeps single-column reachable layout');
  check(await evaluate(`document.querySelector('.command-performance').getBoundingClientRect().top < document.querySelector('.command-side').getBoundingClientRect().top`), '390 radar precedes detail column');
  const radarShot = await screenshotClip('#commandRadar', 'command-radar.png');
  await evaluate('scrollTo(0,0)');
  await click('#commandAllNodes');
  const mobileHeights = await evaluate(`[...document.querySelectorAll('#commandMobileNodes .mobile-node-row')].map(el=>({text:el.innerText,h:el.getBoundingClientRect().height,display:getComputedStyle(el).display}))`);
  check(await evaluate(`!document.getElementById('commandMobileNodes').hidden && document.getElementById('commandAllNodes').getAttribute('aria-expanded') === 'true' && document.querySelectorAll('#commandMobileNodes .mobile-node-row').length === 13`), '390 all-causes list expands');
  check(mobileHeights.every(row => row.h >= 44), '390 all-causes rows meet touch height', JSON.stringify(mobileHeights));
  await click('#commandMobileNodes [data-node="detail_mismatch"]');
  const mobileDetail = await evaluate(`document.getElementById('commandNodeDetail').innerText`);
  check(await evaluate(`document.querySelector('#commandMobileNodes [data-node=detail_mismatch]').getAttribute('aria-pressed') === 'true' && document.querySelector('#graphNodes [data-node=detail_mismatch]').getAttribute('aria-pressed') === 'true' && document.getElementById('commandNodeDetail').innerText.includes('细节错配')`), 'mobile list shares selection with graph', mobileDetail);
  await setViewport(320, 720);
  check(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), '320px has no page horizontal overflow');
  const narrowButtons = await evaluate(`[...document.querySelectorAll('.mobile-node-row, .mobile-node-bar button, .graph-controls button, #commandContinue, .node-train, .monitor-row, #commandShowAll')].filter(el => el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return {text:el.innerText,left:r.left,right:r.right};})`);
  check(narrowButtons.every(rect => rect.left >= -1 && rect.right <= 321), '320px visible controls stay within page', JSON.stringify(narrowButtons.filter(rect => rect.left < -1 || rect.right > 321)));

  await setViewport(1366, 768);
  await evaluate('scrollTo(0,0)');
  check(await evaluate(`document.querySelector('.tabnav').getClientRects().length > 0`), 'wide command center keeps learning tabs visible');
  await evaluate(`document.getElementById('tab-command').focus()`);
  await key('ArrowRight', 'ArrowRight', 39);
  check(await evaluate(`document.body.dataset.view === 'reading' && document.activeElement.id === 'tab-reading'`), 'tab arrow key wraps and moves focus');
  await click('#tab-command');
  check(await evaluate(`document.body.dataset.view === 'command' && document.querySelector('.tabnav').getClientRects().length > 0`), 'command tab returns from learning view');
  await click('#graphZoomIn');
  check(await evaluate(`document.getElementById('graphStage').style.getPropertyValue('--graph-zoom') === '1.1'`), 'graph zoom control works');
  await click('#graphReset');
  await delay(350);
  check(await evaluate(`document.getElementById('graphStage').style.getPropertyValue('--graph-zoom') === '1'`), 'graph reset works');
  check(await evaluate(`document.getElementById('graphBaseExpand').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.machine-deck').length === 4`), '3D machine deck starts expanded');
  const expandedDeckPoints = await evaluate(`document.querySelector('.machine-deck.deck-glass .deck-top').getAttribute('points')`);
  await click('#graphBaseCollapse');
  await delay(450);
  const collapsedDeckPoints = await evaluate(`document.querySelector('.machine-deck.deck-glass .deck-top').getAttribute('points')`);
  check(collapsedDeckPoints !== expandedDeckPoints && await evaluate(`document.getElementById('graphBaseCollapse').getAttribute('aria-pressed') === 'true'`), '3D machine deck collapses');
  await click('#graphBaseExpand');
  await delay(450);
  check(await evaluate(`document.getElementById('graphBaseExpand').getAttribute('aria-pressed') === 'true' && document.querySelector('.machine-deck.deck-glass .deck-top').getAttribute('points') !== ${JSON.stringify(collapsedDeckPoints)}`), '3D machine deck expands again');
  const scopePoint = await evaluate(`(() => { const r=document.querySelector('[data-node=scope_expansion]').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...scopePoint });
  await delay(120);
  check(await evaluate(`document.getElementById('graphReticle').classList.contains('is-visible') && !document.getElementById('graphReticle').classList.contains('is-locked') && document.querySelector('[data-link=scope_expansion]').classList.contains('is-hovered')`), 'hover shows reticle and highlighted leader');
  await click('[data-node="scope_expansion"]');
  await delay(380);
  const focusedReticle = await evaluate(`(() => {
    const v=document.getElementById('graphViewport').getBoundingClientRect();
    const n=document.querySelector('[data-node=scope_expansion]').getBoundingClientRect();
    return {dx:Math.abs((n.left+n.width/2)-(v.left+v.width/2)),dy:Math.abs((n.top+n.height/2)-(v.top+v.height/2)),locked:document.getElementById('graphReticle').classList.contains('is-locked'),selected:document.querySelector('[data-link=scope_expansion]').classList.contains('is-selected')};
  })()`);
  check(focusedReticle.locked && focusedReticle.selected && focusedReticle.dx < 2 && focusedReticle.dy < 2, 'selection locks and centers target', JSON.stringify(focusedReticle));
  await click('#graphReset');
  await delay(350);
  await evaluate(`document.querySelector('[data-node=causal_inversion]').focus()`);
  await key('Enter', 'Enter', 13);
  check(await evaluate(`document.querySelector('[data-node=causal_inversion]').getAttribute('aria-pressed') === 'true'`), 'keyboard Enter selects graph node');
  await click('#graphReset');
  await delay(350);
  const beforeDrag = await evaluate(`(() => { const p=s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};}; return {near:p('[data-node=attitude_shift]'),far:p('[data-node=causal_inversion]'),deck:document.querySelector('.machine-deck.deck-glass .deck-top').getAttribute('points')}; })()`);
  const dragStart = await evaluate(`(() => {
    const r = document.getElementById('graphViewport').getBoundingClientRect();
    const x = r.left + 24, y = r.top + 24;
    return { x, y, blank: !document.elementFromPoint(x, y)?.closest('button') };
  })()`);
  check(dragStart.blank, 'graph drag starts in blank area');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragStart.x, y: dragStart.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: dragStart.x, y: dragStart.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: dragStart.x + 120, y: dragStart.y + 30, button: 'left' });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragStart.x + 120, y: dragStart.y + 30, button: 'left', clickCount: 1 });
  await delay(380);
  const afterDrag = await evaluate(`(() => { const p=s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};}; return {near:p('[data-node=attitude_shift]'),far:p('[data-node=causal_inversion]')}; })()`);
  const nearMove = Math.hypot(afterDrag.near.x - beforeDrag.near.x, afterDrag.near.y - beforeDrag.near.y);
  const farMove = Math.hypot(afterDrag.far.x - beforeDrag.far.x, afterDrag.far.y - beforeDrag.far.y);
  check(nearMove > 1 && farMove > 1 && Math.abs(nearMove - farMove) > 2, 'drag gives near and far nodes different motion', JSON.stringify({nearMove,farMove,beforeDrag,afterDrag}));
  check(await evaluate(`document.querySelector('.machine-deck.deck-glass .deck-top').getAttribute('points') !== ${JSON.stringify(beforeDrag.deck)}`), '3D machine deck tilts with drag');
  await click('#graphReset');
  await delay(350);
  const afterReset = await evaluate(`(() => { const p=s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2};}; return {near:p('[data-node=attitude_shift]'),far:p('[data-node=causal_inversion]'),selected:document.querySelector('[data-node=reading]').getAttribute('aria-pressed'),transform:document.getElementById('graphStage').style.transform}; })()`);
  check(afterReset.selected === 'true' && Math.abs(afterReset.near.x - beforeDrag.near.x) < 1.5 && Math.abs(afterReset.far.y - beforeDrag.far.y) < 1.5, 'graph reset restores default projection', JSON.stringify(afterReset));
  check(await evaluate(`document.getElementById('graphBaseExpand').getAttribute('aria-pressed') === 'true' && document.querySelector('.machine-deck.deck-glass .deck-top').getAttribute('points') === ${JSON.stringify(expandedDeckPoints)}`), 'graph reset restores expanded 3D machine deck');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  check(await evaluate(`getComputedStyle(document.querySelector('.graph-node')).animationName === 'none' && getComputedStyle(document.querySelector('.graph-node')).transitionDuration === '0s'`), 'reduced motion removes graph animation');
  check(await evaluate(`getComputedStyle(document.querySelector('.orbit-sweep')).animationName === 'none' && getComputedStyle(document.querySelector('.machine-deck')).transitionDuration === '0s'`), 'reduced motion stops 3D sandbox animation');

  await click('#stationHome');
  await click('#changeExamLevel');
  await click('[data-exam-level=CET6]');
  await click('[data-station=command]');
  check(await evaluate(`document.getElementById('commandLogs').innerText.includes('暂无练习记录')`), 'CET6 does not inherit CET4 reading records');
  await click('#commandContinue');
  check(await evaluate(`!document.getElementById('labStage').hidden && document.querySelector('#labStage [data-act=submit]') && JSON.parse(localStorage.getItem('cet.lab.v1.CET6')).presetId === 'cet6-feedback'`), 'CET6 start opens a CET6 question directly');
  await click('#tab-command');
  await click('[data-reading-drill=banked]');
  check(await evaluate(`document.getElementById('commandStationTitle').textContent.includes('选词填空') && document.querySelector('#graphNodes [data-node=word_form]') && !document.querySelector('#graphNodes [data-node=scope_expansion]')`), 'word bank has its own command graph');
  await click('#commandContinue');
  check(await evaluate(`document.querySelectorAll('#labPresetList .preset').length === 10 && document.querySelectorAll('#labStage .opt-btn').length === 15 && document.getElementById('labCustomBtn').hidden`), 'word bank uses the shared evidence workbench with ten blanks and fifteen words');
  await click('#labStage [data-key=B]');
  await click('#labStage [data-sid=s1]');
  await click('#labStage [data-act=submit]');
  check(await evaluate(`Boolean(document.querySelector('#labStage .hint-text')) && !document.querySelector('#labStage .verdict')`), 'word bank hint keeps the answer hidden');
  await click('#labStage [data-act=reanswer]');
  await click('#labStage [data-key=E]');
  await click('#labStage [data-act=submit]');
  check(await evaluate(`document.getElementById('labStage').innerText.includes('词性或句法不符') && document.querySelector('#labStage .verdict').innerText.includes('重答 E 正确')`), 'word bank diagnoses wrong word class and verifies reanswer');
  await click('#labStage [data-act=transfer]');
  check(await evaluate(`document.getElementById('labStage').innerText.includes('Samples were collected')`), 'word bank picks a fresh transfer question for the diagnosed skill');
  await click('#labStage [data-key=C]');
  await click('#labStage [data-sid=s1]');
  await click('#labStage [data-act=submit-transfer]');
  await click('#labStage [data-act=summary]');
  await click('#labStage [data-act=next-question]');
  check(await evaluate(`document.querySelector('#labPresetList [aria-current=step]').dataset.id === 'banked-CET6-2'`), 'word bank continues to the next unfinished blank');
  if (process.env.CET_TEST_OUTPUT) await screenshot('banked-training.png');
  await click('#labBackBtn');
  check(await evaluate(`document.getElementById('commandLogs').innerText.includes('banked-CET6-1') && document.getElementById('commandMonitor').innerText.includes('词性或句法不符')`), 'word bank diagnosis populates the word bank dashboard');
  await click('[data-reading-drill=matching]');
  check(await evaluate(`document.getElementById('commandStationTitle').textContent.includes('长篇阅读匹配') && document.querySelector('#graphNodes [data-node=matching_keyword_only]') && !document.getElementById('commandLogs').innerText.includes('banked-CET6-1')`), 'matching dashboard has its own nodes and records');
  await click('#commandContinue');
  check(await evaluate(`document.querySelectorAll('#labStage .passage-label').length === 12 && document.querySelectorAll('#labPresetList .preset').length === 10`), 'matching presents labelled paragraphs with ten guided questions');
  await click('#labPresetList [data-id=matching-CET6-6]');
  await click('#labStage [data-key=I]');
  await click('#labStage [data-sid=I1]');
  await click('#labStage [data-act=submit]');
  await click('#labStage [data-act=reanswer]');
  await click('#labStage [data-key=A]');
  await click('#labStage [data-sid=I1]');
  await click('#labStage [data-sid=A3]');
  await click('#labStage [data-act=submit]');
  check(await evaluate(`document.getElementById('labStage').innerText.includes('相似词干扰') && document.querySelector('#labStage .cmp-arrow').textContent === '≈' && document.querySelector('#labStage .ev-hi').dataset.sid === 'A3'`), 'matching compares the statement, correct paragraph and a curated distractor');
  await setViewport(390, 844);
  check(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), 'matching review fits narrow screens');
  if (process.env.CET_TEST_OUTPUT) {
    await evaluate(`document.querySelector('#labStage .evidence-card').scrollIntoView({block:'center'})`);
    await screenshot('matching-review-mobile.png');
  }
  await click('#labStage [data-act=transfer]');
  await click('#labStage [data-key=A]');
  await click('#labStage [data-sid=A1]');
  await click('#labStage [data-act=submit-transfer]');
  check(await evaluate(`document.querySelector('#labStage .verdict').innerText.includes('同类题首答 A 正确')`), 'matching verifies a transfer answer on a fresh passage');
  await click('#tab-command');
  await click('[data-reading-drill=banked]');
  await click('#commandContinue');
  check(await evaluate(`document.querySelector('#labPresetList [aria-current=step]').dataset.id === 'banked-CET6-2'`), 'switching question types restores each independent draft');
  await click('#tab-writing');
  await click('#stationWritingTimer');
  await evaluate(`(() => {
    const input = document.getElementById('stationWritingText');
    input.value = 'A fair project assessment can include feedback from each team member.';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  check(await evaluate(`document.getElementById('stationWordCount').textContent.includes('11 词') && document.getElementById('stationWritingTimer').disabled`), 'writing word counter and timer work together');
  await click('#stationWritingGrade');
  await waitFor(`!document.getElementById('stationWritingReview').hidden`, 'writing feedback');
  check(await evaluate(`document.getElementById('stationWritingReview').innerText.includes('/ 15') && document.getElementById('writingHistory').querySelector('progress')`), 'writing station renders feedback and updates its score history');
  if (process.env.CET_TEST_OUTPUT) await screenshot('writing-review-mobile.png');
  await click('#tab-listening');
  const clip = Buffer.alloc(44 + 16_000);
  clip.write('RIFF'); clip.writeUInt32LE(clip.length - 8, 4); clip.write('WAVEfmt ', 8);
  clip.writeUInt32LE(16, 16); clip.writeUInt16LE(1, 20); clip.writeUInt16LE(1, 22);
  clip.writeUInt32LE(8000, 24); clip.writeUInt32LE(16000, 28); clip.writeUInt16LE(2, 32); clip.writeUInt16LE(16, 34);
  clip.write('data', 36); clip.writeUInt32LE(16_000, 40);
  const clipPath = join(profile, 'test-audio.wav');
  writeFileSync(clipPath, clip);
  await send('DOM.enable');
  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#listeningAudioFile' });
  await send('DOM.setFileInputFiles', { nodeId, files: [clipPath] });
  await waitFor(`document.getElementById('listeningAudio').readyState > 0`, 'local audio metadata');
  check(await evaluate(`document.getElementById('listeningAudio').duration === 1`), 'listening station loads local audio');
  for (const [selector, name, content] of [
    ['#listeningKeyFile', 'key.txt', Array.from({ length: 25 }, (_, i) => `${i + 1}. A`).join('\n')],
    ['#listeningTranscriptFile', 'transcript.txt', 'Synthetic sample transcript.'],
  ]) {
    const path = join(profile, name);
    writeFileSync(path, content);
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
    await send('DOM.setFileInputFiles', { nodeId, files: [path] });
  }
  await waitFor(`document.getElementById('listeningKey').value.length === 25 && document.getElementById('listeningTranscript').value.includes('sample')`, 'local answer key and transcript');
  await evaluate(`(() => {
    const first = document.querySelector('#listeningChoices select');
    first.value = 'A';
    first.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await click('#listeningDoneSetup');
  check(await evaluate(`document.getElementById('listeningReview').hidden`), 'listening reference text stays out of the answer sheet');
  await click('#listeningForm button[type=submit]');
  check(await evaluate(`document.getElementById('listeningReview').innerText.includes('1 / 25') && document.getElementById('listeningReview').innerText.includes('Synthetic sample transcript.')`), 'listening submission grades answers and reveals transcript');
  await evaluate(`(() => {
    const cause = document.querySelector('[data-listening-cause="1"]');
    cause.value = '2';
    cause.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  check(await evaluate(`document.getElementById('listeningCauses').textContent.includes('漏听转折或条件 1 题') && document.getElementById('listeningHistory').querySelector('progress').value === 1`), 'listening records manually marked causes and its score history');
  await setViewport(390, 844);
  check(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), 'listening station fits narrow screens');
  if (process.env.CET_TEST_OUTPUT) await screenshot('listening-review-mobile.png');
  await send('Page.reload', { ignoreCache: true });
  await waitFor(`document.readyState === 'complete' && !document.getElementById('stationCenters').hidden`, 'station drafts reload');
  await click('[data-station=listening]');
  check(await evaluate(`!document.getElementById('listeningReview').hidden && document.querySelector('[data-listening-cause="1"]').value === '2'`), 'reload restores listening review and marked causes');
  const anotherClip = join(profile, 'another-audio.wav');
  writeFileSync(anotherClip, clip);
  const { root: reloadedRoot } = await send('DOM.getDocument');
  const { nodeId: reloadedAudio } = await send('DOM.querySelector', { nodeId: reloadedRoot.nodeId, selector: '#listeningAudioFile' });
  await send('DOM.setFileInputFiles', { nodeId: reloadedAudio, files: [clipPath] });
  check(await evaluate(`document.getElementById('listeningProgress').textContent.includes('1 / 25')`), 'reselecting the same audio restores its answer sheet');
  await send('DOM.setFileInputFiles', { nodeId: reloadedAudio, files: [anotherClip] });
  check(await evaluate(`document.getElementById('listeningProgress').textContent.includes('0 / 25') && document.getElementById('listeningReview').hidden && document.getElementById('listeningKey').value === ''`), 'a different audio file clears unrelated answers and reference material');
  await send('DOM.setFileInputFiles', { nodeId: reloadedAudio, files: [clipPath] });
  check(await evaluate(`document.getElementById('listeningProgress').textContent.includes('1 / 25') && document.querySelector('[data-listening-cause="1"]').value === '2'`), 'switching back to an earlier recording restores its own sheet and review');
  await click('#tab-writing');
  check(await evaluate(`!document.getElementById('stationWritingReview').hidden && document.getElementById('stationWritingText').value.includes('A fair project assessment')`), 'reload restores the writing draft and its latest feedback');
  await click('#stationHome');
  await click('#changeExamLevel');
  await click('[data-exam-level=CET4]');
  await click('[data-station=command]');
  await click('#commandContinue');
  check(await evaluate(`JSON.parse(localStorage.getItem('cet.lab.v1')).presetId === 'screen-reading'`), 'switching back restores the CET4 reading draft');
  await click('#tab-reading');
  check(await evaluate(`document.getElementById('tab-reading').innerText.includes('阅读工具') && !document.getElementById('subtab-lab')`), 'reading tools replace the duplicate lab entry');
  await click('#toolTrainCustom');
  check(await evaluate(`document.body.dataset.view === 'drill' && document.querySelector('#labStage [data-field=text]').value.includes('Keep this reading draft.')`), 'reading tools pass their passage to the careful-reading custom workbench');
  check(exceptions.length === 0, 'no browser runtime exceptions', exceptions.join('; '));

  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, wideShot, desktopShot, learningShot, mobileShot, radarShot, exceptions }, null, 2));
} finally {
  ws?.close();
  browser.kill();
  await delay(150);
  rmSync(profile, { recursive: true, force: true });
}

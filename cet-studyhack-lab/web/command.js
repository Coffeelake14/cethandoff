import { ERROR_LABELS } from './lab-data.js';
import { escapeHtml } from './markdown.js';
import { openReadingLab, readingPresets, readingProgress } from './lab.js';
import { READING_TYPES } from './station-materials.js';
import { currentExamLevel, currentTab, openEstimator, showTab } from './shell.js';
import { groupErrorRecords, historyStorageStatus, listHistory, summarizeHistory } from './command-history.js';
import { graphNodesFor, commandLabel, initCommandGraph } from './command-graph.js';

const $ = id => document.getElementById(id);
const selected = { node: 'reading' };
let records = [];
let expandedLogs = false;
let baselineReady = false;
let seenKeys = new Set();
let readingType = savedReadingType();

function savedReadingType() {
  try {
    const value = localStorage.getItem(`cet.command.reading.${currentExamLevel()}`);
    if (Object.hasOwn(READING_TYPES, value)) return value;
  } catch { /* selection is optional */ }
  return 'careful';
}

const recordType = record => {
  if (record.questionId.startsWith('banked-')) return 'banked';
  if (record.questionId.startsWith('matching-')) return 'matching';
  return 'careful';
};

const graph = initCommandGraph({ onSelect: nodeId => selectNode(nodeId) });

const metricDefinitions = [
  ['firstCorrect', '首答正确', '可判断主练习'],
  ['evidenceAligned', '首答证据对齐', '可核对证据'],
  ['reanswerCorrect', '重答修正', '首答错误且已重答'],
  ['transferCorrect', '同类题答对且依据对齐', '已提交同类题'],
];

const localTime = timestamp => new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(timestamp));

const activeMaterial = () => readingProgress(currentExamLevel(), readingType);
const continueReading = () => openReadingLab({ kind: readingType });

function renderMetrics(summary) {
  $('commandMetrics').innerHTML = metricDefinitions.map(([key, label, sampleLabel]) => {
    const metric = summary[key];
    const empty = metric.samples === 0;
    const success = !empty && !metric.value.startsWith('0/');
    return `<div class="metric${empty ? ' is-empty' : success ? ' is-success' : ''}">
      <span class="metric-label">${label}</span>
      <strong class="metric-value">${metric.value}</strong>
      <span class="metric-sample">${empty ? '待练习' : `${sampleLabel} · 样本 ${metric.samples}`}</span>
    </div>`;
  }).join('');
}

const RADAR_AXES = [
  ['firstCorrect', '首答'],
  ['evidenceAligned', '依据'],
  ['reanswerCorrect', '重答'],
  ['transferAnswer', '同类答题'],
  ['transferEvidence', '同类依据'],
];

function radarStats(summary) {
  return RADAR_AXES.map(([key, label]) => {
    const metric = summary[key] || { value: '—', samples: 0 };
    const samples = metric.samples || 0;
    const hits = samples ? Number(String(metric.value).split('/')[0]) || 0 : 0;
    return { key, label, samples, hits, rate: samples ? Math.min(1, hits / samples) : 0 };
  });
}

function renderRadar(summary) {
  const host = $('commandRadar');
  if (!host) return;
  const stats = radarStats(summary);
  const meta = $('commandRadarMeta');
  if (meta) {
    meta.textContent = summary.mainCount || summary.transferCount
      ? `主练习 ${summary.mainCount} · 同类 ${summary.transferCount}`
      : '等待第一份已判定记录';
  }
  const CX = 125, CY = 104, R = 80;
  const DROP = 22;
  const angleOf = index => -Math.PI / 2 + (Math.PI * 2 * index) / stats.length;
  const pointAt = (index, radius, dy = 0) => {
    const angle = angleOf(index);
    return `${(CX + Math.cos(angle) * radius).toFixed(1)},${(CY + Math.sin(angle) * radius + dy).toFixed(1)}`;
  };
  const vertexAt = (index, radius) => {
    const angle = angleOf(index);
    return { x: CX + Math.cos(angle) * radius, y: CY + Math.sin(angle) * radius };
  };
  const rings = [.25, .5, .75, 1].map(f =>
    `<polygon class="radar-ring" points="${stats.map((_, i) => pointAt(i, R * f)).join(' ')}"/>`).join('');
  const axes = stats.map((item, i) =>
    `<line class="radar-axis${item.samples ? '' : ' is-empty'}" x1="${CX}" y1="${CY}" x2="${pointAt(i, R).split(',')[0]}" y2="${pointAt(i, R).split(',')[1]}"/>`).join('');
  const shape = stats.map((item, i) => pointAt(i, R * item.rate)).join(' ');
  const floor = `<ellipse class="radar-floor" cx="${CX}" cy="${CY + DROP}" rx="${R + 20}" ry="${(R + 20) * .26}"/>
    <polygon class="radar-floor-shape" points="${stats.map((item, i) => pointAt(i, R * item.rate, DROP)).join(' ')}"/>`;
  const stilts = stats.map((item, i) => {
    if (!item.samples) return '';
    const top = vertexAt(i, R * item.rate);
    return `<line class="radar-stilt" x1="${top.x.toFixed(1)}" y1="${top.y.toFixed(1)}" x2="${top.x.toFixed(1)}" y2="${(top.y + DROP).toFixed(1)}"/>`;
  }).join('');
  const pylons = stats.map((item, i) => {
    if (!item.samples) return '';
    const top = vertexAt(i, R * item.rate);
    const tone = item.hits === 0 ? ' is-zero' : item.hits === item.samples ? ' is-full' : '';
    return `<g class="radar-pylon${tone}">
      <path d="M${(top.x - 4).toFixed(1)},${top.y.toFixed(1)} L${(top.x - 4).toFixed(1)},${(top.y + DROP).toFixed(1)} L${(top.x + 4).toFixed(1)},${(top.y + DROP).toFixed(1)} L${(top.x + 4).toFixed(1)},${top.y.toFixed(1)} Z"/>
      <ellipse cx="${top.x.toFixed(1)}" cy="${top.y.toFixed(1)}" rx="4" ry="1.8"/>
    </g>`;
  }).join('');
  const vertices = stats.map((item, i) =>
    `<circle class="radar-vertex${item.samples ? '' : ' is-empty'}" cx="${pointAt(i, R * item.rate).split(',')[0]}" cy="${pointAt(i, R * item.rate).split(',')[1]}" r="${item.samples ? 3 : 2.2}"/>`).join('');
  const labels = stats.map((item, i) => {
    const angle = angleOf(i);
    const lx = CX + Math.cos(angle) * (R + 20);
    const ly = CY + Math.sin(angle) * (R + 16);
    const anchor = Math.abs(Math.cos(angle)) < .25 ? 'middle' : Math.cos(angle) > 0 ? 'start' : 'end';
    const sample = item.samples ? `${item.hits}/${item.samples}` : '无样本';
    return `<g class="radar-label${item.samples ? '' : ' is-empty'}">
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}">${escapeHtml(item.label)}</text>
      <text class="radar-sample" x="${lx.toFixed(1)}" y="${(ly + 11).toFixed(1)}" text-anchor="${anchor}">${sample}</text>
    </g>`;
  }).join('');
  const summaryText = stats.map(item => `${item.label}${item.samples ? `${item.hits}/${item.samples}` : '无样本'}`).join('，');
  const legend = stats.map(item => {
    const tone = !item.samples ? ' is-empty' : item.hits === 0 ? ' is-zero' : '';
    return `<li class="radar-item${tone}">
      <span class="radar-item-label">${escapeHtml(item.label)}</span>
      <b class="radar-item-value">${item.samples ? `${item.hits}/${item.samples}` : '—'}</b>
      <small class="radar-item-note">${item.samples ? `${Math.round(item.rate * 100)}% 命中` : '无样本'}</small>
    </li>`;
  }).join('');
  host.innerHTML = `<div class="radar-chart">
      <svg viewBox="0 0 250 232" role="img" aria-label="五轴战绩雷达：${escapeHtml(summaryText)}">
        ${rings}${axes}
        ${floor}${stilts}${pylons}
        <polygon class="radar-shape" points="${shape}"/>
        ${vertices}${labels}
      </svg>
    </div>
    <ul class="radar-legend">${legend}</ul>`;
}

function countFor(nodeId) {
  const main = records.filter(record => record.kind === 'main' && record.firstAnswer.judgeable);
  if (nodeId === 'reading') return main.length;
  return main.filter(record => record.errorType === nodeId).length;
}

function renderNodeDetail() {
  const nodes = graphNodesFor(readingType);
  const node = nodes.find(item => item.id === selected.node) || nodes[0];
  const label = node.core ? READING_TYPES[readingType] : commandLabel(node.id);
  const group = groupErrorRecords(records.filter(record => record.firstAnswer.judgeable && record.kind === 'main'))
    .find(item => item.errorType === node.id);
  const count = group?.count || countFor(node.id);
  let description = '选择一个节点，查看对应错因和训练入口。';
  let action = '';
  if (node.id === 'writing') {
    description = '在写作作战台限时写作，查看字数与逐句反馈。';
    action = '<button type="button" class="node-train" data-action="writing">打开写作作战台</button>';
  } else if (node.id === 'listening') {
    description = '在听力作战台播放本地录音，作答后对照答案与原文。';
    action = '<button type="button" class="node-train" data-action="listening">打开听力作战台</button>';
  } else if (node.peripheral) {
    description = '该模块暂不纳入阅读错因图谱，可前往参考估分查看现有能力。';
    action = '<button type="button" class="node-train" data-action="estimator">前往参考估分</button>';
  } else if (node.id === 'reading' && activeMaterial()) {
    description = `当前练习：${activeMaterial().title}。草稿与阶段会完整保留，从顶部继续。`;
  } else if (node.id === 'reading') {
    description = countFor('reading')
      ? `${countFor('reading')} 次主练习已公开诊断。选择一个琥珀节点查看错因。`
      : '还没有可核对的主练习。先做一篇，再从这里查看真实错因。';
  } else {
    const presets = readingPresets(currentExamLevel(), readingType);
    const preset = presets.find(item => item.errorType === node.id)
      || presets.find(item => Object.values(item.traps).some(trap => trap.type === node.id));
    const training = preset?.number ? `第 ${preset.number} 题 · ${preset.title}` : preset?.title;
    description = training ? `对应训练：${training}` : '可在主练习中补选证据、调整信心并完成复盘。';
    if (preset) action = `<button type="button" class="node-train" data-action="train" data-preset="${preset.id}">${escapeHtml(training)}</button>`;
  }
  $('commandNodeDetail').innerHTML = `<div class="node-detail-top"><div><h4>${escapeHtml(label)}</h4><p>${escapeHtml(description)}</p></div>
    <span class="detail-count">${node.peripheral ? '外围' : count ? `${count} 次` : '暂无记录'}</span></div>${action}`;
}

function selectNode(nodeId) {
  selected.node = nodeId;
  renderNodeDetail();
  graph.setSelected(nodeId);
  document.querySelectorAll('.monitor-row').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.node === nodeId));
  });
  if (nodeId === 'none' || nodeId === 'evidence_insufficient') {
    if (nodeId === 'evidence_insufficient') {
      $('commandGraphStatus').textContent = '证据不足：回到练习补选最直接的原文依据';
    }
    $('commandLogTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function renderMonitor(groups) {
  if (!groups.length) {
    $('commandMonitor').innerHTML = '<div class="command-empty">完成一道阅读练习后，这里会显示本机的错因记录</div>';
    return;
  }
  $('commandMonitor').innerHTML = groups.map(group => `<button type="button" class="monitor-row" data-node="${escapeHtml(group.errorType)}" aria-pressed="${selected.node === group.errorType}">
    <span class="monitor-name">${escapeHtml(ERROR_LABELS[group.errorType] || group.errorType)}</span>
    <span class="monitor-count">${group.count}</span>
    <span class="monitor-meta">${localTime(group.latest)} · ${escapeHtml(group.sources.join(' / '))}</span>
  </button>`).join('');
}

function logTitle(record) {
  if (record.kind === 'transfer') {
    return record.firstAnswer.correct && record.evidence.aligned ? '同类题已提交 · 答对且依据对齐' : '同类题已提交 · 仍需巩固';
  }
  return record.errorType === 'none' ? '已查看错因 · 无明显错因' : `已查看错因 · ${ERROR_LABELS[record.errorType] || record.errorType}`;
}

function renderLogs() {
  const visible = expandedLogs ? records : records.slice(0, 8);
  $('commandShowAll').hidden = records.length <= 8;
  $('commandShowAll').textContent = expandedLogs ? '收起' : '查看全部';
  if (!visible.length) {
    $('commandLogs').innerHTML = '<div class="command-empty">暂无练习记录</div>';
    return;
  }
  $('commandLogs').innerHTML = visible.map(record => `<div class="log-row ${record.kind}${/AI|云端/.test(record.source) ? ' ai' : ''}" data-record-key="${escapeHtml(record.key)}">
    <span class="log-dot" aria-hidden="true"></span>
    <div class="log-main"><div class="log-title">${escapeHtml(logTitle(record))}</div>
      <div class="log-meta">${record.kind === 'transfer' ? '同类题' : '主练习'} · ${escapeHtml(record.questionId)} · ${escapeHtml(record.source)}</div></div>
    <time class="log-time" datetime="${new Date(record.submittedAt).toISOString()}">${localTime(record.submittedAt)}</time>
  </div>`).join('');
}

function renderContinue() {
  const active = activeMaterial();
  $('commandContinueLabel').textContent = active ? '继续当前练习' : '开始阅读练习';
  $('commandContextNote').textContent = active
    ? `当前练习：${active.title}${active.number ? ` · 第 ${active.number} 题` : ''} · 草稿与阶段已保留。`
    : '从首答、证据和重答开始，查看错因诊断并完成同类训练。';
  $('commandStationTitle').textContent = `${READING_TYPES[readingType]}作战中心`;
  for (const button of document.querySelectorAll('[data-reading-drill]')) {
    button.setAttribute('aria-pressed', String(button.dataset.readingDrill === readingType));
  }
}

function flashRecord(record) {
  graph.pulse(record);
  const logRow = [...$('commandLogs').querySelectorAll('.log-row')]
    .find(row => row.dataset.recordKey === record.key);
  logRow?.classList.add('record-flash');
  const errorTarget = record.kind === 'main' ? record.errorType : 'reading';
  const monitorRow = [...$('commandMonitor').querySelectorAll('.monitor-row')]
    .find(row => row.dataset.node === errorTarget);
  monitorRow?.classList.add('record-flash');
  const metric = record.kind === 'transfer' ? $('commandMetrics').children[3] : null;
  metric?.classList.add('record-flash');
  setTimeout(() => {
    logRow?.classList.remove('record-flash');
    monitorRow?.classList.remove('record-flash');
    metric?.classList.remove('record-flash');
  }, 850);
}

function refresh({ allowFeedback = false } = {}) {
  const history = listHistory();
  records = history.filter(record => record.level === currentExamLevel() && recordType(record) === readingType);
  const fresh = baselineReady ? records.filter(record => !seenKeys.has(record.key)) : [];
  if (!baselineReady) {
    seenKeys = new Set(history.map(record => record.key));
    baselineReady = true;
  }
  let feedback = null;
  if (allowFeedback && fresh.length) {
    fresh.forEach(record => seenKeys.add(record.key));
    feedback = fresh[0];
    selected.node = feedback.kind === 'main' ? feedback.errorType : 'reading';
  }
  const localMain = records.filter(record => record.kind === 'main' && record.firstAnswer.judgeable);
  const groups = groupErrorRecords(localMain);
  const storage = historyStorageStatus();
  $('commandStorageWarning').innerHTML = storage.unavailable ? '<p class="storage-warning" role="status">记录仅在本次打开期间可用</p>' : '';
  const summary = summarizeHistory(records);
  renderMetrics(summary);
  renderRadar(summary);
  renderNodeDetail();
  renderMonitor(groups);
  renderLogs();
  renderContinue();
  $('commandGraphStatus').textContent = localMain.length
    ? `本机已记录 ${localMain.length} 次可核对主练习`
    : '真实题库图谱 · 等待第一次练习';
  graph.setData({ selected: selected.node, records, kind: readingType });
  if (feedback) requestAnimationFrame(() => flashRecord(feedback));
}

function openTraining(button) {
  if (button.dataset.action === 'writing' || button.dataset.action === 'listening') {
    showTab(button.dataset.action);
    $(`tab-${button.dataset.action}`).focus();
    return;
  }
  if (button.dataset.action === 'continue') {
    continueReading();
    return;
  }
  if (button.dataset.action === 'estimator') {
    openEstimator();
    return;
  }
  openReadingLab({ kind: readingType, presetId: button.dataset.preset });
}

$('commandContinue').addEventListener('click', continueReading);
const readingNav = $('readingSubnav');
function syncReadingNav() {
  if (!readingNav) return;
  const tool = currentTab() === 'reading';
  for (const button of readingNav.querySelectorAll('[data-reading-drill]')) {
    button.setAttribute('aria-pressed', String(!tool && button.dataset.readingDrill === readingType));
  }
  readingNav.querySelector('[data-reading-tool]')?.setAttribute('aria-pressed', String(tool));
}
function selectReadingType(kind) {
  if (!Object.hasOwn(READING_TYPES, kind)) return;
  if (kind !== readingType) {
    readingType = kind;
    try { localStorage.setItem(`cet.command.reading.${currentExamLevel()}`, kind); } catch { /* selection remains active */ }
    selected.node = 'reading';
    expandedLogs = false;
  }
  showTab('command');
  syncReadingNav();
}
readingNav.addEventListener('click', event => {
  const mode = event.target.closest('[data-reading-drill]')?.dataset.readingDrill;
  if (mode) { selectReadingType(mode); return; }
  if (event.target.closest('[data-reading-tool]')) {
    showTab('reading');
    syncReadingNav();
  }
});
window.addEventListener('cet:readingtype', event => selectReadingType(event.detail.kind));
$('commandShowAll').addEventListener('click', () => { expandedLogs = !expandedLogs; renderLogs(); });
$('commandNodeDetail').addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (button) openTraining(button);
});
$('commandMonitor').addEventListener('click', event => {
  const button = event.target.closest('[data-node]');
  if (button) selectNode(button.dataset.node);
});

window.addEventListener('cet:viewchange', event => {
  syncReadingNav();
  if (event.detail.key !== 'command') return;
  refresh({ allowFeedback: true });
});
window.addEventListener('cet:levelchange', () => {
  readingType = savedReadingType();
  selected.node = 'reading';
  expandedLogs = false;
});
window.addEventListener('storage', event => {
  if (event.key?.startsWith('cet.command.history.v1.')) {
    refresh({ allowFeedback: currentTab() === 'command' });
  }
});

export function initCommandCenter() {
  syncReadingNav();
  refresh();
}


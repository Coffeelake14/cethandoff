const $ = id => document.getElementById(id);

const TABS = [
  { key: 'command', tab: 'tab-command', view: 'view-command', title: 'CET-4 阅读作战中心 · StudyHack' },
  { key: 'writing', tab: 'tab-writing', view: 'view-writing', title: 'CET 写作作战中心 · StudyHack' },
  { key: 'listening', tab: 'tab-listening', view: 'view-listening', title: 'CET 听力作战中心 · StudyHack' },
  { key: 'estimator', tab: 'tab-estimator', view: 'view-estimator', title: '四六级参考估分 · StudyHack' },
  { key: 'reading', tab: 'tab-reading', view: 'view-reading', title: '四六级阅读工具 · StudyHack' },
  { key: 'drill', tab: 'tab-drill', view: 'view-drill', title: 'CET 阅读作战训练 · StudyHack' },
];
const CENTER_LABELS = {
  command: '阅读作战中心',
  writing: '写作作战中心',
  listening: '听力作战中心',
  estimator: '参考估分',
};
const READING_VIEWS = new Set(['command', 'reading', 'drill']);

const FEATURE_NAMES = ['train', 'explain', 'grade', 'recommend', 'scan'];
const listeners = new Set();
let capabilities = { status: 'unknown', features: Object.fromEntries(FEATURE_NAMES.map(name => [name, false])) };
let requiresVisitor = false;
let capabilitiesPromise = null;
let connected = false;

function notifyCapabilities() {
  const snapshot = getCapabilities();
  for (const listener of listeners) {
    try { listener(snapshot); } catch {}
  }
}

export function getCapabilities() {
  return { status: capabilities.status, features: { ...capabilities.features } };
}

export function isFeatureEnabled(name) {
  return capabilities.status === 'ready' && capabilities.features[name] === true;
}

export function onCapabilities(listener) {
  listeners.add(listener);
  listener(getCapabilities());
  return () => listeners.delete(listener);
}

async function issueVisitor() {
  const res = await fetch('/functions/v1/app?action=visitor', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
  });
  if (!res.ok) {
    const error = new Error('暂不可用，请重试。');
    error.code = 'capability_unavailable';
    throw error;
  }
}

export async function refreshCapabilities() {
  if (capabilitiesPromise) return capabilitiesPromise;
  capabilitiesPromise = (async () => {
    capabilities = { status: 'loading', features: { ...capabilities.features } };
    notifyCapabilities();
    try {
      const res = await fetch('/functions/v1/app?action=capabilities', {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
      });
      if (!res.ok) throw new Error('capabilities_unavailable');
      const data = await res.json();
      const features = data?.features;
      if (!features || typeof features !== 'object' || Array.isArray(features)) throw new Error('capabilities_invalid');
      requiresVisitor = data.requiresVisitor === true;
      capabilities = {
        status: 'ready',
        features: Object.fromEntries(FEATURE_NAMES.map(name => [name, features[name] === true])),
      };
    } catch {
      capabilities = { status: 'unknown', features: { ...capabilities.features } };
    } finally {
      capabilitiesPromise = null;
      notifyCapabilities();
    }
    return getCapabilities();
  })();
  return capabilitiesPromise;
}

export async function requireFeature(name) {
  const current = getCapabilities();
  if (current.status !== 'ready' || !current.features[name]) await refreshCapabilities();
  if (!isFeatureEnabled(name)) {
    const error = new Error('暂不可用，请重试。');
    error.code = 'capability_unavailable';
    throw error;
  }
  if (requiresVisitor) await issueVisitor();
  return true;
}

const UNAVAILABLE_CODES = new Set([
  'ai_not_configured', 'ai_access_denied', 'ai_rate_limited', 'ai_conflict',
  'ai_initialization_conflict', 'ai_resource_repair_required', 'ai_initialization_pending',
  'ai_initialization_rejected', 'ai_service_unavailable', 'ai_request_unknown',
  'ai_response_invalid', 'ai_empty_result', 'ai_quota_exceeded', 'ai_generation_failed',
  'ai_terminated', 'ai_incomplete', 'ai_timeout', 'ai_feature_unavailable',
  'ai_quota_unavailable', 'ai_visitor_quota_exceeded', 'ai_budget_blocked',
  'ai_issue_rate_limited', 'visitor_required', 'forbidden_origin',
]);

export function aiErrorMessage(error, fallback = '暂不可用，请重试。') {
  const code = String(error?.code || error?.message || '');
  if (code === 'capability_unavailable' || code.startsWith('sse_') || UNAVAILABLE_CODES.has(code)) return fallback;
  if (error?.name === 'TypeError' || error?.name === 'AbortError') return fallback;
  return error?.message || fallback;
}

export function toast(message, kind = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<svg><use href="#${kind === 'err' ? 'i-alert' : 'i-ok'}"/></svg><span></span>`;
  el.querySelector('span').textContent = message;
  $('toastRegion').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 240); }, 2800);
}

export function setStatus(state, text) {
  $('statusPill').dataset.state = state;
  $('statusText').textContent = text;
}

const LEVEL_KEY = 'cet.exam.level';
let examLevel = 'CET4';
let hasStoredLevel = false;
try {
  const saved = localStorage.getItem(LEVEL_KEY);
  if (saved === 'CET4' || saved === 'CET6') {
    examLevel = saved;
    hasStoredLevel = true;
  }
} catch { /* default level remains available */ }
let activeTab = 'command';

const levelLabel = () => examLevel === 'CET6' ? 'CET-6' : 'CET-4';
const centerKey = tab => READING_VIEWS.has(tab) ? 'command' : tab;

export function currentExamLevel() { return examLevel; }

function syncSwitcher() {
  for (const button of document.querySelectorAll('#stationLevels [data-exam-level]')) {
    button.setAttribute('aria-pressed', String(button.dataset.examLevel === examLevel));
  }
}

function setSwitcher(open) {
  const pop = $('stationSwitcherPop');
  const button = $('stationSwitcherBtn');
  if (!pop || !button) return;
  pop.hidden = !open;
  button.setAttribute('aria-expanded', String(open));
  if (open) syncSwitcher();
}

export function currentTab() {
  return activeTab;
}

export function showTab(key) {
  const active = TABS.find(t => t.key === key) || TABS[0];
  const previous = activeTab;
  activeTab = active.key;
  const selectedKey = centerKey(active.key);
  $('tab-drill').hidden = true;
  $('tab-reading').hidden = true;
  for (const t of TABS) {
    const visibleOn = t.key === selectedKey;
    $(t.tab).setAttribute('aria-selected', String(visibleOn));
    $(t.tab).tabIndex = visibleOn ? 0 : -1;
    $(t.view).classList.toggle('active', t.key === active.key);
  }
  $('readingSubnav').hidden = !READING_VIEWS.has(active.key);
  document.body.dataset.view = active.key;
  document.title = active.key === 'command'
    ? `${levelLabel()} 阅读作战中心 · StudyHack`
    : active.title;
  $('brandSub').textContent = `${levelLabel()} · ${CENTER_LABELS[selectedKey] || '四六级备考作战中心'}`;
  syncSwitcher();
  setSwitcher(false);
  if (previous !== active.key) window.scrollTo(0, 0);
  window.dispatchEvent(new CustomEvent('cet:viewchange', { detail: { key: active.key } }));
}

export function openEstimator() {
  showTab('estimator');
  $('tab-estimator')?.focus();
}

async function probeHealth() {
  try {
    const res = await fetch('/functions/v1/app?action=health', { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error('health_unavailable');
    const data = await res.json();
    connected = Boolean(data?.ok);
  } catch {
    connected = false;
  }
  setStatus(connected ? 'ready' : 'down', connected ? '已连接' : '服务离线');
}

export function initShell() {
  for (const t of TABS) {
    $(t.tab).addEventListener('click', () => showTab(t.key));
    $(t.tab).addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const visible = TABS.filter(item => !$(item.tab).hidden);
      const idx = visible.findIndex(x => x.key === t.key);
      const next = visible[(idx + (e.key === 'ArrowRight' ? 1 : visible.length - 1)) % visible.length];
      showTab(next.key);
      $(next.tab).focus();
    });
  }
  const switcher = $('stationSwitcher');
  const switcherButton = $('stationSwitcherBtn');
  const switcherPop = $('stationSwitcherPop');
  switcherButton.addEventListener('click', event => {
    event.stopPropagation();
    setSwitcher(switcherPop.hidden);
  });
  switcher.addEventListener('click', event => event.stopPropagation());
  document.addEventListener('click', () => setSwitcher(false));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || switcherPop.hidden) return;
    setSwitcher(false);
    switcherButton.focus();
  });
  $('stationLevels').addEventListener('click', event => {
    const level = event.target.closest('[data-exam-level]')?.dataset.examLevel;
    if (level !== 'CET4' && level !== 'CET6') return;
    const previous = currentExamLevel();
    if (level !== previous && !window.dispatchEvent(new Event('cet:beforelevelchange', { cancelable: true }))) return;
    examLevel = level;
    try { localStorage.setItem(LEVEL_KEY, level); } catch { /* optional persistence */ }
    if (level !== previous) window.dispatchEvent(new CustomEvent('cet:levelchange', { detail: { level, previous } }));
    hasStoredLevel = true;
    setSwitcher(false);
    showTab(activeTab);
  });
  showTab('command');
  if (!hasStoredLevel) setSwitcher(true);
  void probeHealth();
  void refreshCapabilities();
}

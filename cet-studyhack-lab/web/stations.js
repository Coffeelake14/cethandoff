import { currentExamLevel, currentTab } from './shell.js';
import { stepBar } from './lab.js';
import { gradeDetailHtml, requestGrade } from './estimator.js';
import { escapeHtml } from './markdown.js';
import { WRITING_TASKS } from './station-materials.js';
import { createStationDashboard } from './station-dashboard.js';

const $ = id => document.getElementById(id);
const writingView = $('view-writing');
const writingDuration = 30 * 60_000;
let writingDraft;
let writingLevel;
let writingRequest = null;
let writingDashboard = null;
let timerId;

function readDraft(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

function saveDraft(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* in-memory draft stays available */ }
}

const writingKey = () => `cet.station.writing.${writingLevel}`;
export const levelLabel = level => level === 'CET6' ? 'CET-6' : 'CET-4';
const writingSteps = ['读题', '限时写作', '获取反馈', '按反馈修改'];

const historyKey = (station, level) => `cet.station.history.${station}.${level}`;
const inMemoryHistory = new Map();

export function stationHistory(station, level) {
  const key = historyKey(station, level);
  const saved = inMemoryHistory.get(key) || readDraft(key);
  return Array.isArray(saved) ? saved.filter(item => Number.isFinite(item?.at)) : [];
}

export function recordStationResult(station, level, { score = null, detail, errors = [], metrics = {} }) {
  const key = historyKey(station, level);
  const history = [{ score, detail, errors, metrics, at: Date.now() }, ...stationHistory(station, level)].slice(0, 100);
  inMemoryHistory.set(key, history);
  saveDraft(key, history);
  window.dispatchEvent(new CustomEvent('cet:stationrecord', { detail: { station, level } }));
}

export function renderStationHistory(station, level, total) {
  const history = stationHistory(station, level);
  const scored = history.filter(item => Number.isFinite(item.score));
  const highest = scored.length ? Math.max(...scored.map(item => item.score)) : 0;
  $(`${station}History`).innerHTML = history.length
    ? `${scored.length ? `<div class="station-best"><label for="${station}ScoreProgress">最近成绩 <b>${scored[0].score} / ${total}</b></label>
      <progress id="${station}ScoreProgress" value="${scored[0].score}" max="${total}"></progress>
      <p class="hint">最高 ${highest} / ${total}</p></div>` : ''}
      <ol class="station-history-list">${history.map(item =>
      `<li><b>${Number.isFinite(item.score) ? `${item.score} / ${total}` : '已交卷'}</b><span>${escapeHtml(item.detail || '')}</span><time>${new Date(item.at).toLocaleString('zh-CN')}</time></li>`).join('')}</ol>`
    : '<p class="hint">完成一次练习后，结果会显示在这里。</p>';
}

function showWritingFeedback(focus = false) {
  const feedback = writingDraft.review?.text === writingDraft.text.trim() ? writingDraft.review.feedback : null;
  const panel = $('stationWritingReview');
  panel.hidden = !feedback;
  if (!feedback) return;
  panel.innerHTML = `<div class="card-head"><span class="chip t"><svg><use href="#i-check"/></svg></span>
    <div><h2>写作反馈 · ${feedback.score} / 15</h2><p class="hint">${feedback.relevance === 'checked' ? '已结合题目检查切题' : '未检查切题'} · 语言训练参考</p></div></div>
    <div class="card-body"><p>${escapeHtml(feedback.comment || '')}</p>${gradeDetailHtml(feedback)}
    <button type="button" class="btn btn-primary" id="stationReviseWriting">返回草稿修改</button></div>`;
  if (focus) panel.focus();
}

function refreshWritingStage() {
  const active = writingRequest ? 3 : !$('stationWritingReview').hidden ? 4 : writingDraft.text.trim() || writingDraft.startedAt ? 2 : 1;
  $('stationWritingSteps').innerHTML = stepBar(active, writingSteps);
  $('writingStageLabel').textContent = writingSteps[active - 1];
}

function refreshWritingInfo() {
  if (!writingDraft || !$('stationWordCount')) return;
  const task = WRITING_TASKS[writingLevel];
  const count = (writingDraft.text.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length;
  $('stationWordCount').textContent = `${count} 词 · 建议 ${task.min}–${task.max} 词`;
  $('stationWordCount').dataset.inRange = String(count >= task.min && count <= task.max);
  const remaining = writingDraft.startedAt
    ? Math.max(0, Math.ceil((writingDraft.startedAt + writingDuration - Date.now()) / 1000))
    : writingDuration / 1000;
  $('stationWritingClock').textContent = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  $('stationWritingTimer').disabled = Boolean(writingDraft.startedAt && remaining);
  $('stationWritingTimer').textContent = remaining || !writingDraft.startedAt ? '开始计时' : '重新计时';
  $('stationWritingClock').setAttribute('aria-label', remaining ? `剩余 ${remaining} 秒` : '写作计时已结束');
}

function renderWriting() {
  writingLevel = currentExamLevel();
  writingDashboard?.destroy();
  writingDashboard = null;
  const task = WRITING_TASKS[writingLevel];
  const saved = readDraft(writingKey());
  writingDraft = {
    text: typeof saved?.text === 'string' ? saved.text.slice(0, 4000) : '',
    startedAt: Number.isFinite(saved?.startedAt) && saved.startedAt <= Date.now() ? saved.startedAt : null,
    review: Number.isFinite(saved?.review?.feedback?.score) ? saved.review : null,
  };
  writingView.innerHTML = `
    <div class="command-shell station-command"><div class="command-console">
    <div class="command-toolbar station-command-toolbar">
      <div class="command-context"><h2 class="command-context-title"><span class="live-dot"></span>${levelLabel(writingLevel)} · 写作作战中心</h2>
        <p>限时写作 · 草稿与逐句反馈</p></div>
      <div class="station-timer"><time id="stationWritingClock"></time><button type="button" class="btn btn-sm" id="stationWritingTimer">开始计时</button></div>
    </div>
    <div class="station-overview">
      <section><span>当前任务</span><strong>${escapeHtml(task.title)}</strong><small>原创练习</small></section>
      <section><span>作答进度</span><strong id="stationWordCount"></strong><small>自动保存草稿</small></section>
      <section><span>训练状态</span><strong id="writingStageLabel">准备写作</strong><small>完成后可查看逐句反馈</small></section>
    </div>
    <div id="writingDashboard"></div>
    <div class="lab-grid station-training">
      <aside class="card lab-side">
        <div class="card-head"><span class="chip t"><svg><use href="#i-book"/></svg></span><div><h2>最近成绩</h2><p class="hint">当前级别 · 本机反馈记录</p></div></div>
        <div class="card-body" id="writingHistory"></div>
      </aside>
      <div class="lab-main lab-stage">
        <div id="stationWritingSteps"></div>
        <section class="card stage-card">
          <div class="card-head"><span class="chip t"><svg><use href="#e-i-write"/></svg></span><div><h2>${escapeHtml(task.title)}</h2><p class="hint">原创练习 · ${task.min}–${task.max} 词</p></div></div>
          <div class="card-body">
            <p lang="en">${escapeHtml(task.prompt)}</p>
            ${task.opening ? `<p>请用以下句子开头</p><blockquote lang="en">${escapeHtml(task.opening)}</blockquote>` : ''}
            <form id="stationWritingForm">
              <label for="stationWritingText">你的作文</label>
              <textarea class="station-editor" id="stationWritingText" lang="en" spellcheck="false" maxlength="4000">${escapeHtml(writingDraft.text)}</textarea>
              <p class="hint">草稿保存在当前浏览器。获取反馈时，作文会发送至 Qoder Cloud Agents。</p>
              <div class="stage-actions"><button type="submit" class="btn btn-primary" id="stationWritingGrade">获取逐句反馈</button></div>
            </form>
            <p role="status" id="stationWritingStatus"></p>
          </div>
        </section>
        <section id="stationWritingReview" class="card stage-card" tabindex="-1" hidden></section>
      </div>
    </div></div></div>`;
  renderStationHistory('writing', writingLevel, 15);
  writingDashboard = createStationDashboard({
    host: $('writingDashboard'),
    station: 'writing',
    history: stationHistory('writing', writingLevel),
    onPractice: () => $('stationWritingText')?.focus(),
  });
  showWritingFeedback();
  refreshWritingStage();
  refreshWritingInfo();
}

async function gradeWriting() {
  if (writingRequest) return;
  const writing = writingDraft.text.trim();
  const status = $('stationWritingStatus');
  if (writing.length < 10) { status.textContent = '请至少写一段完整内容后再提交。'; return; }
  const level = writingLevel;
  const task = WRITING_TASKS[level];
  const prompt = [task.prompt, task.opening && `Required opening: ${task.opening}`].filter(Boolean).join('\n');
  const draft = writingDraft;
  const button = $('stationWritingGrade');
  const editor = $('stationWritingText');
  const controller = new AbortController();
  writingRequest = controller;
  const timeout = setTimeout(() => controller.abort(), 65_000);
  button.disabled = true;
  editor.readOnly = true;
  $('stationWritingReview').hidden = true;
  refreshWritingStage();
  status.textContent = '正在请求写作反馈…';
  try {
    const result = await requestGrade({ writing, writingPrompt: prompt }, controller.signal, {
      level, onStatus: message => { status.textContent = message; },
    });
    if (controller.signal.aborted) return;
    if (!result?.writing || !Number.isFinite(result.writing.score)) throw new Error('暂未获得完整反馈，可以重试。');
    const feedback = result.writing;
    const revised = Boolean(draft.review && draft.text.trim() !== draft.review.text);
    draft.review = { text: writing, feedback };
    saveDraft(`cet.station.writing.${level}`, draft);
    const wordCount = (writing.match(/[A-Za-z0-9]+(?:['’\-][A-Za-z0-9]+)*/g) || []).length;
    recordStationResult('writing', level, {
      score: feedback.score, detail: task.title,
      errors: Array.isArray(feedback.errors) ? feedback.errors.map(error => error.type) : [],
      metrics: {
        wordRange: wordCount >= task.min && wordCount <= task.max,
        timed: Boolean(draft.startedAt),
        relevance: feedback.relevance === 'checked',
        revised,
      },
    });
    if (writingDraft !== draft) return;
    renderStationHistory('writing', level, 15);
    writingDashboard?.refresh(stationHistory('writing', level));
    showWritingFeedback(currentTab() === 'writing');
    status.textContent = '反馈已生成。';
  } catch (error) {
    status.textContent = error.name === 'AbortError' ? '反馈已取消或超时，可以重试。' : error.message;
  } finally {
    clearTimeout(timeout);
    if (writingRequest === controller) writingRequest = null;
    button.disabled = false;
    editor.readOnly = false;
    if (writingDraft === draft) {
      if ($('stationWritingReview').hidden) showWritingFeedback();
      refreshWritingStage();
    }
  }
}

export function initStations() {
  writingView.addEventListener('input', event => {
    if (event.target.id !== 'stationWritingText') return;
    writingDraft.text = event.target.value;
    saveDraft(writingKey(), writingDraft);
    $('stationWritingStatus').textContent = '';
    showWritingFeedback();
    refreshWritingInfo();
    refreshWritingStage();
  });
  writingView.addEventListener('click', event => {
    if (event.target.closest('#stationReviseWriting')) { $('stationWritingText').focus(); return; }
    if (event.target.id !== 'stationWritingTimer' || event.target.disabled) return;
    writingDraft.startedAt = Date.now();
    saveDraft(writingKey(), writingDraft);
    refreshWritingInfo();
    refreshWritingStage();
  });
  writingView.addEventListener('submit', event => { event.preventDefault(); void gradeWriting(); });
  window.addEventListener('cet:levelchange', () => {
    writingRequest?.abort();
  });
  window.addEventListener('cet:viewchange', () => {
    clearInterval(timerId);
    if (currentTab() !== 'writing') return;
    if (writingLevel !== currentExamLevel()) renderWriting();
    refreshWritingInfo();
    timerId = setInterval(refreshWritingInfo, 1000);
  });
}

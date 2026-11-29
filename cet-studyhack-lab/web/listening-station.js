import { currentExamLevel, currentTab } from './shell.js';
import { stepBar } from './lab.js';
import { escapeHtml } from './markdown.js';
import { levelLabel, recordStationResult, renderStationHistory, stationHistory } from './stations.js';
import { LISTENING_PAPERS } from './listening-papers.js';
import { createStationDashboard } from './station-dashboard.js';

const $ = id => document.getElementById(id);
const QUESTION_COUNT = 25;
const choices = ['A', 'B', 'C', 'D'];
const materials = new Map();
let activeLevel;
let activeMaterial;
let listeningDashboard = null;
const steps = ['选择材料', '听音作答', '交卷核对', '错题复听'];
const reviewCauses = ['没听清语音', '没听出同义改写', '漏听转折或条件', '混淆数字或细节', '定位晚或漏答'];
const listeningKey = level => `cet.station.listening.${level}`;
const textImports = new WeakMap();
const recentDrafts = new Map();

function storedDrafts(level) {
  if (recentDrafts.has(level)) return recentDrafts.get(level);
  try {
    const saved = JSON.parse(localStorage.getItem(listeningKey(level)) || 'null');
    if (Array.isArray(saved?.recent)) return saved.recent.filter(entry => Array.isArray(entry?.answers)).slice(0, 10);
    if (Array.isArray(saved)) return [{ answers: saved, fingerprint: '' }];
    if (Array.isArray(saved?.answers)) return [saved];
  } catch { /* an unavailable store does not prevent practice */ }
  return [];
}

function loadDraft(level, fingerprint) {
  const drafts = storedDrafts(level);
  const saved = fingerprint ? drafts.find(entry => entry.fingerprint === fingerprint) : drafts[0];
  return {
    answers: Array.from({ length: QUESTION_COUNT }, (_, i) => choices.includes(saved?.answers[i]) ? saved.answers[i] : ''),
    fingerprint: typeof saved?.fingerprint === 'string' ? saved.fingerprint : '',
    reviewKey: /^[A-D]{25}$/.test(saved?.reviewKey || '') ? saved.reviewKey : '',
    causes: Array.isArray(saved?.causes) ? saved.causes.slice(0, QUESTION_COUNT) : [],
  };
}

function saveAnswers() {
  const { answers, fingerprint, reviewKey, causes } = activeMaterial;
  const recent = [{ answers: answers.slice(), fingerprint, reviewKey, causes: causes.slice() },
    ...storedDrafts(activeLevel).filter(draft => (draft.fingerprint || '') !== fingerprint)].slice(0, 10);
  recentDrafts.set(activeLevel, recent);
  try {
    localStorage.setItem(listeningKey(activeLevel), JSON.stringify({ recent }));
  } catch { /* the current answer sheet stays in memory */ }
}

function updateProgress() {
  const answered = activeMaterial.answers.filter(Boolean).length;
  $('listeningProgress').textContent = `已答 ${answered} / ${QUESTION_COUNT}`;
  const step = activeMaterial.reviewKey ? 4 : answered === QUESTION_COUNT ? 3 : activeMaterial.audio || answered ? 2 : 1;
  $('listeningSteps').innerHTML = stepBar(step, steps);
  $('listeningStageLabel').textContent = steps[step - 1];
}

function clearReview() {
  activeMaterial.reviewKey = '';
  activeMaterial.causes = [];
  $('listeningReview').replaceChildren();
  $('listeningReview').hidden = true;
  $('listeningStatus').textContent = '';
}

function showMaterials() {
  const audio = $('listeningAudio');
  audio.hidden = !activeMaterial.audio;
  if (activeMaterial.audio && audio.getAttribute('src') !== activeMaterial.audio) audio.src = activeMaterial.audio;
  if (!activeMaterial.audio && audio.hasAttribute('src')) {
    audio.removeAttribute('src');
    audio.load();
  }
  const paper = $('listeningPaper');
  paper.hidden = !activeMaterial.paper;
  if (activeMaterial.paper) paper.href = activeMaterial.paper;
  else paper.removeAttribute('href');
  $('listeningFilename').textContent = activeMaterial.name || '等待选择本地录音';
}

function renderChoices() {
  $('listeningChoices').innerHTML = activeMaterial.answers.map((answer, i) =>
    `<label>第 ${i + 1} 题 <select data-listening-question="${i}"><option value="">—</option>${
      choices.map(choice => `<option${answer === choice ? ' selected' : ''}>${choice}</option>`).join('')
    }</select></label>`).join('');
}

function mountListeningDashboard() {
  listeningDashboard?.destroy();
  listeningDashboard = createStationDashboard({
    host: $('listeningDashboard'),
    station: 'listening',
    history: stationHistory('listening', activeLevel),
    onPractice: () => $('listeningForm')?.querySelector('select')?.focus(),
  });
}

function restoreSheet() {
  const level = currentExamLevel();
  if (level === activeLevel) {
    if (!listeningDashboard) mountListeningDashboard();
    return;
  }
  activeLevel = level;
  if (!materials.has(level)) {
    materials.set(level, { ...loadDraft(level), audio: '', paper: '', name: '', key: '', transcript: '' });
  }
  activeMaterial = materials.get(level);
  const papers = LISTENING_PAPERS[level];
  $('listeningPreset').innerHTML = papers.map(paper => `<option value="${paper.id}">${paper.label}</option>`).join('');
  selectPaper(papers[0].id);
  $('listeningLevel').textContent = levelLabel(level);
  $('listeningKey').value = activeMaterial.key;
  $('listeningTranscript').value = activeMaterial.transcript;
  for (const id of ['listeningAudioFile', 'listeningPaperFile', 'listeningKeyFile', 'listeningTranscriptFile']) $(id).value = '';
  $('listeningSetup').open = !activeMaterial.audio;
  renderChoices();
  $('listeningStatus').textContent = '';
  renderListeningReview();
  renderStationHistory('listening', level, QUESTION_COUNT);
  mountListeningDashboard();
  showMaterials();
  updateProgress();
}

function selectPaper(id) {
  const paper = LISTENING_PAPERS[activeLevel].find(item => item.id === id);
  if (!paper) return;
  Object.assign(activeMaterial, loadDraft(activeLevel, paper.id), {
    fingerprint: paper.id, audio: paper.audio, paper: paper.paper,
    solution: paper.solution, name: paper.label, key: '', transcript: '',
  });
  $('listeningPreset').value = paper.id;
  renderChoices();
  renderListeningReview();
  showMaterials();
  updateProgress();
}

function chooseFile(input, property, extensionPattern, message) {
  const file = input.files?.[0];
  if (!file) return;
  if (!file.size || !extensionPattern.test(file.name)) {
    $('listeningStatus').textContent = message;
    input.value = '';
    return;
  }
  if (property === 'audio') {
    const fingerprint = JSON.stringify([file.name, file.size, file.lastModified]);
    if (activeMaterial.fingerprint && activeMaterial.fingerprint !== fingerprint) {
      if (activeMaterial.paper) URL.revokeObjectURL(activeMaterial.paper);
      Object.assign(activeMaterial, loadDraft(activeLevel, fingerprint), { paper: '', key: '', transcript: '' });
      $('listeningKey').value = '';
      $('listeningTranscript').value = '';
      for (const id of ['listeningPaperFile', 'listeningKeyFile', 'listeningTranscriptFile']) $(id).value = '';
      renderChoices();
      $('listeningSetup').open = true;
    }
    activeMaterial.fingerprint = fingerprint;
    activeMaterial.name = file.name;
  }
  if (activeMaterial[property]) URL.revokeObjectURL(activeMaterial[property]);
  activeMaterial[property] = URL.createObjectURL(file);
  $('listeningStatus').textContent = '';
  showMaterials();
  if (property === 'audio') renderListeningReview();
  updateProgress();
  saveAnswers();
}

function normalizeKey(raw) {
  const compact = raw.toUpperCase().replace(/[\s,，、;；]+/g, '');
  if (/^[A-D]{25}$/.test(compact)) return compact;
  const numbered = [...raw.toUpperCase().matchAll(/(\d{1,2})[\s.、:：)）-]*([A-D])(?=[\s,，、;；]|$)/g)];
  const remainder = raw.toUpperCase().replace(/\d{1,2}[\s.、:：)）-]*[A-D](?=[\s,，、;；]|$)/g, '').replace(/[\s,，、;；]+/g, '');
  if (!remainder && numbered.length === QUESTION_COUNT && numbered.every((match, i) => Number(match[1]) === i + 1)) {
    return numbered.map(match => match[2]).join('');
  }
  return '';
}

async function importText(input, property) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const material = activeMaterial;
  const request = Symbol();
  textImports.set(input, request);
  const fingerprint = material.fingerprint;
  const previous = material[property];
  const isCurrent = () => textImports.get(input) === request && material === activeMaterial
    && fingerprint === material.fingerprint && previous === material[property];
  try {
    if (!/\.txt$/i.test(file.name) || !file.size || file.size > 160_000) throw new Error('请选择有内容的 UTF-8 TXT 文件，大小上限 160 KB。');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).trim();
    if (!isCurrent()) return;
    const value = property === 'key' ? normalizeKey(text) : text;
    if (!value || value.length > 40000) throw new Error(property === 'key' ? '答案文件需要依序包含 25 个 A–D。' : '原文需要在 40,000 字符以内。');
    const field = $(property === 'key' ? 'listeningKey' : 'listeningTranscript');
    field.value = value;
    field.dispatchEvent(new Event('input'));
    $('listeningStatus').textContent = `已载入 ${file.name}`;
  } catch (error) {
    if (isCurrent()) {
      $('listeningStatus').textContent = error instanceof TypeError ? '该文件无法按 UTF-8 读取，请转换编码后重试。' : error.message;
    }
  }
}

function renderListeningReview() {
  const { answers, reviewKey, causes, transcript } = activeMaterial;
  const review = $('listeningReview');
  review.hidden = !reviewKey;
  if (!reviewKey) { review.replaceChildren(); return; }
  const score = answers.filter((answer, i) => answer === reviewKey[i]).length;
  const wrong = QUESTION_COUNT - score;
  const byCause = reviewCauses.map((label, index) => {
    const count = causes.filter((cause, i) => cause === String(index) && answers[i] !== reviewKey[i]).length;
    return count ? `${label} ${count} 题` : '';
  }).filter(Boolean);
  review.innerHTML = `<div class="card-head"><span class="chip t"><svg><use href="#i-check"/></svg></span>
    <div><h2>本次结果 ${score} / ${QUESTION_COUNT}</h2><p class="hint">依据自带参考答案 · ${wrong} 题待复听</p></div></div>
    <div class="card-body">
      <p class="hint" id="listeningCauses">${byCause.length ? byCause.join(' · ') : wrong ? '复听后可为每道错题标记原因。' : '全部答对。'}</p>
      <div class="stage-actions"><button type="button" class="btn" id="listeningReplay"${activeMaterial.audio ? '' : ' hidden'}>返回录音复听</button></div>
      <ol class="station-listening-results">${answers.map((answer, i) => {
        const correct = answer === reviewKey[i];
        return `<li><div><b>${correct ? '正确' : '需复盘'}</b><span>你的答案 ${answer || '未答'} · 参考答案 ${reviewKey[i]}</span></div>
          ${correct ? '' : `<label>复听错因 <select data-listening-cause="${i}" aria-label="第 ${i + 1} 题错因"><option value="">待标记</option>${reviewCauses.map((label, index) =>
            `<option value="${index}"${causes[i] === String(index) ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`}</li>`;
      }).join('')}</ol>
      ${transcript.trim() ? `<details open><summary>听力原文</summary><pre>${escapeHtml(transcript.trim())}</pre></details>` : ''}
    </div>`;
}

function submitListening(event) {
  event.preventDefault();
  const key = normalizeKey(activeMaterial.key) || activeMaterial.reviewKey;
  if (!/^[A-D]{25}$/.test(key)) {
    if (!activeMaterial.answers.some(Boolean)) {
      $('listeningStatus').textContent = '请至少作答一题再交卷。';
      return;
    }
    saveAnswers();
    recordStationResult('listening', activeLevel, {
      detail: activeMaterial.name,
      metrics: {
        answered: activeMaterial.answers.filter(Boolean).length,
        complete: activeMaterial.answers.every(Boolean),
        reviewed: false,
      },
    });
    renderStationHistory('listening', activeLevel, QUESTION_COUNT);
    listeningDashboard?.refresh(stationHistory('listening', activeLevel));
    const review = $('listeningReview');
    review.innerHTML = `<div class="card-body"><h2>本次作答</h2><p>请打开配套解析核对答案和听力原文。</p>
      <a class="btn btn-primary" href="${escapeHtml(activeMaterial.solution)}" target="_blank" rel="noopener noreferrer">打开配套解析</a>
      <p>核对后可标记本次需要复盘的原因。</p>
      <div class="listening-cause-options">${reviewCauses.map((cause, index) => `<label><input type="checkbox" value="${index}" data-session-cause> ${cause}</label>`).join('')}</div>
      <button type="button" class="btn" id="saveListeningCauses">保存复盘原因</button>
      <p role="status" id="listeningCauseStatus"></p>
      <ol>${activeMaterial.answers.map(answer => `<li>${escapeHtml(answer || '未答')}</li>`).join('')}</ol></div>`;
    review.hidden = false;
    review.focus();
    return;
  }
  if (!activeMaterial.answers.some(Boolean)) {
    $('listeningStatus').textContent = '请至少作答一题再交卷。';
    return;
  }
  const score = activeMaterial.answers.filter((answer, i) => answer === key[i]).length;
  if (activeMaterial.reviewKey !== key) {
    activeMaterial.reviewKey = key;
    recordStationResult('listening', activeLevel, {
      score,
      detail: activeMaterial.name || '本地听力答题卡',
      metrics: {
        answered: activeMaterial.answers.filter(Boolean).length,
        complete: activeMaterial.answers.every(Boolean),
        reviewed: false,
      },
    });
    renderStationHistory('listening', activeLevel, QUESTION_COUNT);
    listeningDashboard?.refresh(stationHistory('listening', activeLevel));
  }
  saveAnswers();
  $('listeningSetup').open = false;
  $('listeningStatus').textContent = '';
  renderListeningReview();
  updateProgress();
  $('listeningReview').focus();
}

export function initListeningStation() {
  $('listeningPreset').addEventListener('change', event => selectPaper(event.target.value));
  $('listeningAudioFile').addEventListener('change', event =>
    chooseFile(event.target, 'audio', /\.(mp3|m4a|wav|aac|ogg|opus|flac|webm)$/i, '请选择有内容的音频文件，例如 MP3、M4A 或 WAV。'));
  $('listeningPaperFile').addEventListener('change', event =>
    chooseFile(event.target, 'paper', /\.pdf$/i, '请选择有内容的 PDF 文件。'));
  $('listeningAudio').addEventListener('error', () => {
    if (activeMaterial?.audio) $('listeningStatus').textContent = '当前浏览器无法读取此录音，请尝试 MP3 或 WAV。';
  });
  $('listeningKeyFile').addEventListener('change', event => { void importText(event.target, 'key'); });
  $('listeningTranscriptFile').addEventListener('change', event => { void importText(event.target, 'transcript'); });
  $('listeningKey').addEventListener('input', event => {
    activeMaterial.key = event.target.value;
    if (normalizeKey(activeMaterial.key) !== activeMaterial.reviewKey) {
      clearReview();
      updateProgress();
      saveAnswers();
    }
  });
  $('listeningTranscript').addEventListener('input', event => {
    activeMaterial.transcript = event.target.value;
    renderListeningReview();
  });
  $('listeningDoneSetup').addEventListener('click', () => {
    $('listeningSetup').open = false;
    $('listeningSetup').querySelector('summary').focus();
  });
  $('listeningChoices').addEventListener('change', event => {
    if (!event.target.matches('select[data-listening-question]')) return;
    activeMaterial.answers[Number(event.target.dataset.listeningQuestion)] = event.target.value;
    clearReview();
    updateProgress();
    saveAnswers();
  });
  $('listeningForm').addEventListener('submit', submitListening);
  $('listeningReview').addEventListener('click', event => {
    if (event.target.closest('#listeningReplay')) $('listeningAudio').focus();
    if (event.target.closest('#saveListeningCauses')) {
      const errors = [...$('listeningReview').querySelectorAll('[data-session-cause]:checked')].map(input => reviewCauses[Number(input.value)]);
      recordStationResult('listening', activeLevel, { detail: `${activeMaterial.name} · 复盘`, errors, metrics: { reviewed: true } });
      renderStationHistory('listening', activeLevel, QUESTION_COUNT);
      listeningDashboard?.refresh(stationHistory('listening', activeLevel));
      $('listeningCauseStatus').textContent = '复盘原因已保存。';
      event.target.disabled = true;
    }
  });
  $('listeningReview').addEventListener('change', event => {
    if (!event.target.matches('[data-listening-cause]')) return;
    const index = Number(event.target.dataset.listeningCause);
    activeMaterial.causes[index] = event.target.value;
    saveAnswers();
    renderListeningReview();
    $('listeningReview').querySelector(`[data-listening-cause="${index}"]`).focus({ preventScroll: true });
  });
  $('listeningClear').addEventListener('click', () => {
    activeMaterial.answers.fill('');
    for (const select of $('listeningChoices').querySelectorAll('select')) select.value = '';
    clearReview();
    updateProgress();
    saveAnswers();
  });
  window.addEventListener('cet:viewchange', () => {
    if (currentTab() === 'listening') restoreSheet();
    else $('listeningAudio').pause();
  });
}

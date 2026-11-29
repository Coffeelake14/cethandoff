import { escapeHtml } from './markdown.js';

const FOCAL = 940;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const localTime = timestamp => new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
}).format(new Date(timestamp));

const DECKS = [
  { size: 1.94, level: 1.32, thickness: .18, finish: 'base' },
  { size: 1.75, level: 1.17, thickness: .11, finish: 'band' },
  { size: 1.59, level: 1.00, thickness: .12, finish: 'steel' },
  { size: 1.38, level: .83, thickness: .13, finish: 'glass' },
];

const STATIONS = {
  writing: {
    label: '写作',
    total: 15,
    graphTitle: '写作训练拓扑',
    logLabel: '写作反馈',
    emptyMonitor: '提交一次写作反馈后，这里会显示本机错因',
    core: { id: 'writing', label: '写作', x: 0, y: 0, z: 44, core: true, mobilePrimary: true },
    nodes: [
      { id: 'spelling', label: '拼写', x: -270, y: -150, z: 20, mobilePrimary: true, advice: '提交前单独扫一遍拼写、大小写和词形变化。' },
      { id: 'grammar', label: '语法', x: 250, y: -160, z: -20, mobilePrimary: true, advice: '逐句核对主谓一致、时态、非谓语和从句结构。' },
      { id: 'word_choice', label: '选词', x: 330, y: -10, z: 30, mobilePrimary: true, advice: '结合搭配和语境选词，避免从中文逐字直译。' },
      { id: 'collocation', label: '搭配', x: -340, y: -10, z: -30, advice: '集中整理高频动名搭配、介词搭配和固定句型。' },
      { id: 'structure', label: '结构', x: 270, y: 150, z: 10, advice: '先列提纲，确保每段只承担一个清楚的论证任务。' },
      { id: 'coherence', label: '连贯', x: -280, y: 150, z: -10, advice: '用指代和连接词衔接句间关系，避免观点并列堆叠。' },
      { id: 'punctuation', label: '标点', x: 100, y: 220, z: 40, advice: '检查逗号连接、句号边界和英文标点格式。' },
      { id: 'content', label: '内容', x: -100, y: 220, z: -40, advice: '回看题目要求，补齐论点、例证和必要限定。' },
    ],
  },
  listening: {
    label: '听力',
    total: 25,
    graphTitle: '听力训练拓扑',
    logLabel: '听力交卷',
    emptyMonitor: '交卷并标记错因后，这里会显示本机记录',
    core: { id: 'listening', label: '听力', x: 0, y: 0, z: 44, core: true, mobilePrimary: true },
    nodes: [
      { id: 'voice', label: '没听清语音', x: -280, y: -110, z: 30, mobilePrimary: true, advice: '复听连读、弱读和语速变化，跟读关键句。' },
      { id: 'paraphrase', label: '同义改写', x: 260, y: -130, z: -20, mobilePrimary: true, advice: '对照题干与原文的同义替换，不要只找相同单词。' },
      { id: 'condition', label: '转折或条件', x: 300, y: 80, z: 20, mobilePrimary: true, advice: '标记转折、条件和否定，避免只听前半句。' },
      { id: 'detail', label: '数字或细节', x: -300, y: 90, z: -20, advice: '边听边记数字、时间和专有名词，交卷前复核。' },
      { id: 'locate', label: '定位或漏答', x: 0, y: 210, z: 40, advice: '先扫题干关键词，预判答案出现的段落位置。' },
    ],
  },
};

function project(node, yaw, pitch) {
  const ry = yaw * Math.PI / 180;
  const rx = pitch * Math.PI / 180;
  const cosY = Math.cos(ry), sinY = Math.sin(ry);
  const cosX = Math.cos(rx), sinX = Math.sin(rx);
  const x1 = node.x * cosY + node.z * sinY;
  const z1 = -node.x * sinY + node.z * cosY;
  const y1 = node.y * cosX - z1 * sinX;
  const z2 = node.y * sinX + z1 * cosX;
  const depth = FOCAL / (FOCAL - z2);
  return { x: x1 * depth, y: y1 * depth, depth };
}

function averageAxis(history, label, total, read) {
  const values = history.map(read).filter(Number.isFinite);
  if (!values.length) return { label, samples: 0, hits: 0, rate: 0, sampleText: '—' };
  const avg = Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
  return { label, samples: 1, hits: avg, rate: clamp(avg / total, 0, 1), sampleText: `${avg}/${total}` };
}

function countAxis(history, label, test) {
  const samples = history.length;
  const hits = history.filter(test).length;
  return { label, samples, hits, rate: samples ? hits / samples : 0, sampleText: samples ? `${hits}/${samples}` : '—' };
}

const AXES = {
  writing: history => [
    averageAxis(history, '均分', 15, item => item.score),
    countAxis(history, '字数达标', item => item.metrics?.wordRange === true),
    countAxis(history, '限时完成', item => item.metrics?.timed === true),
    countAxis(history, '切题核验', item => item.metrics?.relevance === true),
    countAxis(history, '修改闭环', item => item.metrics?.revised === true),
  ],
  listening: history => [
    averageAxis(history, '正确率', 25, item => item.score),
    averageAxis(history, '作答率', 25, item => item.metrics?.answered),
    countAxis(history, '完整交卷', item => item.metrics?.complete === true),
    countAxis(history, '错因标记', item => Array.isArray(item.errors) && item.errors.length > 0),
    countAxis(history, '复盘完成', item => item.metrics?.reviewed === true),
  ],
};

function renderRadar(host, axes, metaText) {
  const CX = 125, CY = 104, R = 80, DROP = 22;
  const angleOf = index => -Math.PI / 2 + (Math.PI * 2 * index) / axes.length;
  const pointAt = (index, radius, dy = 0) => {
    const angle = angleOf(index);
    return `${(CX + Math.cos(angle) * radius).toFixed(1)},${(CY + Math.sin(angle) * radius + dy).toFixed(1)}`;
  };
  const vertexAt = (index, radius) => {
    const angle = angleOf(index);
    return { x: CX + Math.cos(angle) * radius, y: CY + Math.sin(angle) * radius };
  };
  const rings = [.25, .5, .75, 1].map(f =>
    `<polygon class="radar-ring" points="${axes.map((_, i) => pointAt(i, R * f)).join(' ')}"/>`).join('');
  const gridAxes = axes.map((item, i) =>
    `<line class="radar-axis${item.samples ? '' : ' is-empty'}" x1="${CX}" y1="${CY}" x2="${pointAt(i, R).split(',')[0]}" y2="${pointAt(i, R).split(',')[1]}"/>`).join('');
  const shape = axes.map((item, i) => pointAt(i, R * item.rate)).join(' ');
  const floor = `<ellipse class="radar-floor" cx="${CX}" cy="${CY + DROP}" rx="${R + 20}" ry="${(R + 20) * .26}"/>
    <polygon class="radar-floor-shape" points="${axes.map((item, i) => pointAt(i, R * item.rate, DROP)).join(' ')}"/>`;
  const stilts = axes.map((item, i) => {
    if (!item.samples) return '';
    const top = vertexAt(i, R * item.rate);
    return `<line class="radar-stilt" x1="${top.x.toFixed(1)}" y1="${top.y.toFixed(1)}" x2="${top.x.toFixed(1)}" y2="${(top.y + DROP).toFixed(1)}"/>`;
  }).join('');
  const pylons = axes.map((item, i) => {
    if (!item.samples) return '';
    const top = vertexAt(i, R * item.rate);
    const tone = item.hits === 0 ? ' is-zero' : item.hits === item.samples ? ' is-full' : '';
    return `<g class="radar-pylon${tone}">
      <path d="M${(top.x - 4).toFixed(1)},${top.y.toFixed(1)} L${(top.x - 4).toFixed(1)},${(top.y + DROP).toFixed(1)} L${(top.x + 4).toFixed(1)},${(top.y + DROP).toFixed(1)} L${(top.x + 4).toFixed(1)},${top.y.toFixed(1)} Z"/>
      <ellipse cx="${top.x.toFixed(1)}" cy="${top.y.toFixed(1)}" rx="4" ry="1.8"/>
    </g>`;
  }).join('');
  const vertices = axes.map((item, i) =>
    `<circle class="radar-vertex${item.samples ? '' : ' is-empty'}" cx="${pointAt(i, R * item.rate).split(',')[0]}" cy="${pointAt(i, R * item.rate).split(',')[1]}" r="${item.samples ? 3 : 2.2}"/>`).join('');
  const labels = axes.map((item, i) => {
    const angle = angleOf(i);
    const lx = CX + Math.cos(angle) * (R + 20);
    const ly = CY + Math.sin(angle) * (R + 16);
    const anchor = Math.abs(Math.cos(angle)) < .25 ? 'middle' : Math.cos(angle) > 0 ? 'start' : 'end';
    return `<g class="radar-label${item.samples ? '' : ' is-empty'}">
      <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}">${escapeHtml(item.label)}</text>
      <text class="radar-sample" x="${lx.toFixed(1)}" y="${(ly + 11).toFixed(1)}" text-anchor="${anchor}">${item.sampleText}</text>
    </g>`;
  }).join('');
  const summaryText = axes.map(item => `${item.label}${item.samples ? item.sampleText : '无样本'}`).join('，');
  host.innerHTML = `<div class="radar-chart">
      <svg viewBox="0 0 250 232" role="img" aria-label="五轴战绩雷达：${escapeHtml(summaryText)}">
        ${rings}${gridAxes}${floor}${stilts}${pylons}
        <polygon class="radar-shape" points="${shape}"/>
        ${vertices}${labels}
      </svg>
    </div>
    <ul class="radar-legend">${axes.map(item => {
      const tone = !item.samples ? ' is-empty' : item.hits === 0 ? ' is-zero' : '';
      return `<li class="radar-item${tone}">
        <span class="radar-item-label">${escapeHtml(item.label)}</span>
        <b class="radar-item-value">${item.samples ? item.sampleText : '—'}</b>
        <small class="radar-item-note">${item.samples ? `${Math.round(item.rate * 100)}%` : '无样本'}</small>
      </li>`;
    }).join('')}</ul>`;
  host.dataset.meta = metaText;
}

function nodeStats(cfg, history) {
  const stats = new Map([cfg.core, ...cfg.nodes].map(node => [node.id, { count: 0, latest: 0 }]));
  const core = stats.get(cfg.core.id);
  core.count = history.length;
  core.latest = history[0]?.at || 0;
  for (const item of history) {
    if (!Array.isArray(item.errors)) continue;
    for (const raw of item.errors) {
      const key = typeof raw === 'string' ? raw.toLowerCase() : '';
      const node = cfg.nodes.find(candidate => candidate.id.toLowerCase() === key
        || candidate.label.toLowerCase() === key);
      if (!node || node.core) continue;
      const stat = stats.get(node.id);
      stat.count += 1;
      stat.latest = Math.max(stat.latest, item.at || 0);
    }
  }
  return stats;
}

function machinePoint(core, x, y, z, state) {
  const view = project({ x, y, z }, 12 + state.yaw, -29 + state.pitch);
  return { x: core.x + view.x, y: core.y + view.y, depth: view.depth };
}

const coordinates = points => points.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');

function machineDeck(core, radius, deck, index, state) {
  const level = radius * (deck.level - index * .205);
  const span = radius * deck.size;
  const contour = Array.from({ length: 8 }, (_, side) => {
    const angle = (side + .5) * Math.PI / 4;
    return { x: Math.cos(angle) * span, z: Math.sin(angle) * span * .78 };
  });
  const ring = (height, scale = 1) => contour.map(({ x, z }) =>
    machinePoint(core, x * scale, height, z * scale, state));
  const top = ring(level);
  const bottom = ring(level + radius * deck.thickness);
  const faceDepth = machinePoint(core, 0, level, 0, state).depth;
  const walls = top.flatMap((corner, side) => {
    const next = (side + 1) % top.length;
    if ((corner.depth + top[next].depth) / 2 <= faceDepth) return [];
    return `<polygon class="deck-wall" points="${coordinates([corner, top[next], bottom[next], bottom[side]])}"/>`;
  }).join('');
  const fasteners = ring(level - 1, .9).map(point =>
    `<circle class="deck-fastener" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="1.7"/>`).join('');
  return `<g class="machine-deck deck-${deck.finish}">${walls}
    <polygon class="deck-top" points="${coordinates(top)}"/>
    <polygon class="deck-inlay" points="${coordinates(ring(level - 1, .86))}"/>
    ${fasteners}</g>`;
}

function wireSphere(core, radius, state) {
  const parallels = [-60, -30, 0, 30, 60].map(latitude => ({ latitude }));
  const meridians = [0, 36, 72, 108, 144].map(longitude => ({ longitude }));
  const paths = { near: '', far: '' };
  for (const gridLine of [...parallels, ...meridians]) {
    const points = Array.from({ length: 33 }, (_, index) => {
      const turn = index / 32 * Math.PI * 2;
      const latitude = gridLine.latitude === undefined ? turn : gridLine.latitude * Math.PI / 180;
      const longitude = gridLine.longitude === undefined ? turn : gridLine.longitude * Math.PI / 180;
      return project({
        x: radius * Math.cos(latitude) * Math.cos(longitude),
        y: radius * Math.sin(latitude),
        z: radius * Math.cos(latitude) * Math.sin(longitude),
      }, 24 + state.yaw, -18 + state.pitch);
    });
    let layer = null;
    const coord = point => `${(core.x + point.x).toFixed(1)} ${(core.y + point.y).toFixed(1)}`;
    for (let index = 1; index < points.length; index++) {
      const previous = points[index - 1];
      const current = points[index];
      const nextLayer = previous.depth + current.depth > 2 ? 'near' : 'far';
      if (nextLayer !== layer) paths[nextLayer] += `M${coord(previous)}`;
      paths[nextLayer] += `L${coord(current)}`;
      layer = nextLayer;
    }
  }
  return `<path class="orbit-mesh-back" d="${paths.far}"/><path class="orbit-mesh-front" d="${paths.near}"/>`;
}

function gimbal(core, radius, state) {
  const sections = [[-.52, .92], [1.14, 2.58], [2.84, 4.11], [4.39, 5.46]];
  const points = (start, end, size) => Array.from({ length: 13 }, (_, index) => {
    const angle = start + (end - start) * index / 12;
    const x = Math.cos(angle) * size;
    const z = Math.sin(angle) * size;
    return machinePoint(core, x, x * -.22 + z * .48, z, state);
  });
  return sections.map(([start, end]) => {
    const outer = points(start, end, radius * 1.37);
    const inner = points(end, start, radius * 1.28);
    return `<polygon class="gimbal-segment" points="${coordinates([...outer, ...inner])}"/>`;
  }).join('');
}

function sceneryHtml(cfg, state, width, height, positions, stats) {
  const core = positions.get(cfg.core.id) || { x: width / 2, y: height / 2 };
  const radius = Math.max(66, Math.min(width, height) * .23);
  const rx = Math.max(80, Math.min(width * .38, 340));
  const ry = Math.max(64, Math.min(height * .37, 160));
  const decks = DECKS.map((deck, index) => machineDeck(core, radius, deck, index, state)).join('');
  let ticks = '';
  for (let index = 0; index < 28; index++) {
    const angle = (Math.PI * 2 * index) / 28;
    const x = core.x + Math.cos(angle) * rx;
    const y = core.y + Math.sin(angle) * ry;
    const length = index % 7 === 0 ? 7 : 3;
    ticks += `<line class="orbit-tick" x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x - Math.cos(angle) * length).toFixed(1)}" y2="${(y - Math.sin(angle) * length).toFixed(1)}"/>`;
  }
  const links = cfg.nodes.map(node => {
    const position = positions.get(node.id);
    if (!position) return '';
    const count = stats.get(node.id)?.count || 0;
    const midX = (core.x + position.x) / 2;
    const midY = (core.y + position.y) / 2;
    const controlX = midX - (position.y - core.y) * .07;
    const controlY = midY + (position.x - core.x) * .07;
    const classes = ['graph-link'];
    if (count) classes.push('is-recorded');
    if (state.selected === node.id) classes.push('is-selected');
    return `<path class="${classes.join(' ')}" d="M${core.x} ${core.y}Q${controlX} ${controlY} ${position.x} ${position.y}"/>`;
  }).join('');
  return `<defs>
      <radialGradient id="commandCoreGlow"><stop offset="0" stop-color="#6fe3c0" stop-opacity=".3"/><stop offset="1" stop-color="#6fe3c0" stop-opacity="0"/></radialGradient>
      <linearGradient id="deckSteel" x2="1" y2="1"><stop offset="0" stop-color="#7a8074"/><stop offset=".45" stop-color="#3a4240"/><stop offset="1" stop-color="#22282b"/></linearGradient>
      <linearGradient id="deckGlass" x2="1" y2="1"><stop offset="0" stop-color="#8fe3c6" stop-opacity=".6"/><stop offset="1" stop-color="#2c5148" stop-opacity=".88"/></linearGradient>
    </defs>
    <ellipse class="machine-shadow" cx="${core.x}" cy="${core.y + radius * 1.37}" rx="${radius * 1.92}" ry="${radius * .61}"/>
    ${decks}
    <circle class="core-glow" cx="${core.x}" cy="${core.y}" r="${radius * 1.65}"/>
    <ellipse class="orbit-ring" cx="${core.x}" cy="${core.y}" rx="${rx}" ry="${ry}"/>
    <ellipse class="orbit-ring is-mid" cx="${core.x}" cy="${core.y}" rx="${rx * .72}" ry="${ry * .72}"/>
    <ellipse class="orbit-ring is-far" cx="${core.x}" cy="${core.y}" rx="${rx * 1.16}" ry="${ry * 1.16}"/>
    <path class="orbit-axis" d="M${core.x} ${Math.max(8, core.y - ry * 1.12)}V${Math.min(height - 8, core.y + ry * 1.12)}M${Math.max(8, core.x - rx * 1.08)} ${core.y}H${Math.min(width - 8, core.x + rx * 1.08)}"/>
    <g class="orbit-mesh">${wireSphere(core, radius, state)}</g>
    ${gimbal(core, radius, state)}
    <circle class="orbit-sweep" cx="${core.x}" cy="${core.y}" r="${radius * 1.19}" pathLength="100" style="transform-origin:${core.x}px ${core.y}px"/>
    ${ticks}${links}`;
}

function layout(cfg, state, width, height, compact) {
  const nodes = compact ? [cfg.core, ...cfg.nodes.filter(node => node.mobilePrimary)] : [cfg.core, ...cfg.nodes];
  const projected = nodes.map(node => ({ node, point: project(node, state.yaw, state.pitch) }));
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const { point } of projected) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
  }
  const scale = Math.min(
    (width - (compact ? 150 : 210)) / Math.max(1, maxX - minX),
    (height - 150) / Math.max(1, maxY - minY),
    1.35,
  ) * state.zoom;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const positions = new Map();
  for (const { node, point } of projected) {
    positions.set(node.id, {
      x: width / 2 + (point.x - centerX) * scale,
      y: height / 2 + (point.y - centerY) * scale,
      depth: point.depth,
    });
  }
  return positions;
}

function nodeHtml(cfg, node, count, selected) {
  const classes = ['graph-node'];
  if (node.core) classes.push('core');
  return `<button type="button" class="${classes.join(' ')}" data-sd-node="${node.id}"
    data-mobile-primary="${Boolean(node.mobilePrimary)}" data-recorded="${count > 0}"
    aria-pressed="${selected === node.id}"
    aria-label="${escapeHtml(node.label)}，${count ? `本地记录 ${count} 次` : '暂无本地记录'}">
    <span class="node-marker" aria-hidden="true"><span class="node-dot"></span><span class="node-corners"><i></i><i></i><i></i><i></i></span></span>
    <span class="node-label">${escapeHtml(node.label)}${count ? `<em>${count} 次记录</em>` : ''}</span>
  </button>`;
}

export function createStationDashboard({ host, station, history = [], onPractice = null }) {
  const cfg = STATIONS[station];
  if (!host || !cfg) throw new Error('unknown station dashboard');
  const state = {
    yaw: 0, pitch: 0, zoom: 1, selected: cfg.core.id,
    history: [...history].sort((a, b) => b.at - a.at), expanded: false,
  };
  let stats = nodeStats(cfg, state.history);
  let drag = null;

  host.className = 'station-dashboard';
  host.innerHTML = `<div class="command-grid">
      <section class="command-panel command-performance">
        <div class="command-section-head"><h3>五轴战绩</h3><span data-sd-radar-meta></span></div>
        <div class="radar-wrap" data-sd-radar></div>
        <details class="performance-stats" open>
          <summary>本机统计 · 可收起</summary>
          <div class="metric-list" data-sd-metrics></div>
          <p class="command-footnote">仅统计本机已保存的${escapeHtml(cfg.label)}记录；标记越完整，雷达越接近真实表现。</p>
        </details>
      </section>
      <section class="command-panel command-graph-panel">
        <div class="command-section-head command-graph-head">
          <div><h3>${escapeHtml(cfg.graphTitle)}</h3><p data-sd-status role="status">正在读取本机记录…</p></div>
          <div class="graph-controls" role="group" aria-label="${escapeHtml(cfg.label)}拓扑缩放">
            <button type="button" data-sd-zoom-in aria-label="放大拓扑">＋</button>
            <button type="button" data-sd-zoom-out aria-label="缩小拓扑">−</button>
            <button type="button" data-sd-reset>重置</button>
          </div>
        </div>
        <div class="graph-viewport" data-sd-viewport>
          <div class="graph-stage" data-sd-stage>
            <svg class="orbit-map" data-sd-svg aria-hidden="true"></svg>
            <div class="graph-nodes" data-sd-nodes role="group" aria-label="选择${escapeHtml(cfg.label)}错因节点"></div>
          </div>
        </div>
        <div class="mobile-node-bar">
          <span>图内显示核心与主要错因</span>
          <button type="button" data-sd-all aria-expanded="false">全部错因 <b data-sd-all-count></b></button>
        </div>
        <div class="mobile-node-list" data-sd-mobile role="group" hidden></div>
      </section>
      <aside class="command-side">
        <section class="command-panel command-detail-panel">
          <div class="command-section-head"><h3>选中对象</h3><span>点击节点查看</span></div>
          <div class="node-detail" data-sd-detail aria-live="polite"></div>
        </section>
        <section class="command-panel command-monitor">
          <div class="command-section-head"><h3>错因监测</h3><span>按真实记录排序</span></div>
          <div class="monitor-list" data-sd-monitor></div>
        </section>
      </aside>
    </div>
    <section class="command-panel command-logs">
      <div class="command-section-head">
        <div><h3>练习日志</h3><p>本机近 100 条${escapeHtml(cfg.logLabel)}记录 · 倒序</p></div>
        <button type="button" class="command-text-btn" data-sd-more hidden>查看全部</button>
      </div>
      <div class="log-list" data-sd-logs></div>
    </section>`;

  const refs = {
    radar: host.querySelector('[data-sd-radar]'),
    radarMeta: host.querySelector('[data-sd-radar-meta]'),
    metrics: host.querySelector('[data-sd-metrics]'),
    status: host.querySelector('[data-sd-status]'),
    viewport: host.querySelector('[data-sd-viewport]'),
    svg: host.querySelector('[data-sd-svg]'),
    nodes: host.querySelector('[data-sd-nodes]'),
    mobile: host.querySelector('[data-sd-mobile]'),
    all: host.querySelector('[data-sd-all]'),
    allCount: host.querySelector('[data-sd-all-count]'),
    detail: host.querySelector('[data-sd-detail]'),
    monitor: host.querySelector('[data-sd-monitor]'),
    logs: host.querySelector('[data-sd-logs]'),
    more: host.querySelector('[data-sd-more]'),
  };

  function renderDetail() {
    const node = cfg.nodes.find(item => item.id === state.selected) || cfg.core;
    const stat = stats.get(node.id) || { count: 0, latest: 0 };
    const description = node.core
      ? `${cfg.label}作战台的本机记录入口。完成一次练习后，雷达、拓扑和日志会同步更新。`
      : node.advice;
    refs.detail.innerHTML = `<div class="node-detail-top"><div><h4>${escapeHtml(node.label)}</h4><p>${escapeHtml(description)}</p></div>
      <span class="detail-count">${stat.count ? `${stat.count} 次` : '暂无记录'}</span></div>
      <button type="button" class="node-train" data-sd-practice>回到${escapeHtml(cfg.label)}训练</button>`;
  }

  function renderMonitor() {
    const groups = cfg.nodes
      .map(node => ({ node, ...(stats.get(node.id) || { count: 0, latest: 0 }) }))
      .filter(group => group.count > 0)
      .sort((a, b) => b.count - a.count || b.latest - a.latest);
    if (!groups.length) {
      refs.monitor.innerHTML = `<div class="command-empty">${escapeHtml(cfg.emptyMonitor)}</div>`;
      return;
    }
    refs.monitor.innerHTML = groups.map(group => `<button type="button" class="monitor-row" data-sd-node="${group.node.id}" aria-pressed="${state.selected === group.node.id}">
      <span class="monitor-name">${escapeHtml(group.node.label)}</span>
      <span class="monitor-count">${group.count}</span>
      <span class="monitor-meta">${group.latest ? localTime(group.latest) : '本机记录'}</span>
    </button>`).join('');
  }

  function renderLogs() {
    const visible = state.expanded ? state.history : state.history.slice(0, 8);
    refs.more.hidden = state.history.length <= 8;
    refs.more.textContent = state.expanded ? '收起' : '查看全部';
    if (!visible.length) {
      refs.logs.innerHTML = '<div class="command-empty">暂无练习记录</div>';
      return;
    }
    refs.logs.innerHTML = visible.map(item => {
      const title = Number.isFinite(item.score)
        ? `${cfg.logLabel} · ${item.score} / ${cfg.total}`
        : `${cfg.logLabel} · 已提交`;
      const errors = Array.isArray(item.errors) && item.errors.length
        ? item.errors.slice(0, 3).join(' / ')
        : '未标记错因';
      return `<div class="log-row">
        <span class="log-dot" aria-hidden="true"></span>
        <div class="log-main"><div class="log-title">${escapeHtml(title)}</div>
          <div class="log-meta">${escapeHtml(item.detail || cfg.label)} · ${escapeHtml(errors)}</div></div>
        <time class="log-time" datetime="${new Date(item.at).toISOString()}">${localTime(item.at)}</time>
      </div>`;
    }).join('');
  }

  function renderData() {
    state.history.sort((a, b) => b.at - a.at);
    stats = nodeStats(cfg, state.history);
    const axes = AXES[station](state.history);
    renderRadar(refs.radar, axes, '');
    refs.radarMeta.textContent = state.history.length
      ? `${state.history.length} 次记录 · ${localTime(state.history[0].at)}`
      : '等待第一份本机记录';
    refs.metrics.innerHTML = axes.map(item => {
      const tone = !item.samples ? ' is-empty' : item.hits === 0 ? '' : ' is-success';
      return `<div class="metric${tone}">
        <span class="metric-label">${escapeHtml(item.label)}</span>
        <strong class="metric-value">${item.samples ? item.sampleText : '—'}</strong>
        <span class="metric-sample">${item.samples ? `${Math.round(item.rate * 100)}% · 本机记录` : '待练习'}</span>
      </div>`;
    }).join('');
    refs.status.textContent = state.history.length
      ? `本机已记录 ${state.history.length} 次${cfg.label}练习`
      : '等待第一次练习';
    refs.nodes.innerHTML = [cfg.core, ...cfg.nodes].map(node => {
      const count = stats.get(node.id)?.count || 0;
      return nodeHtml(cfg, node, count, state.selected);
    }).join('');
    refs.mobile.innerHTML = cfg.nodes.map(node => {
      const count = stats.get(node.id)?.count || 0;
      return `<button type="button" class="mobile-node-row" data-sd-node="${node.id}" data-recorded="${count > 0}" aria-pressed="${state.selected === node.id}">
        <span>${escapeHtml(node.label)}<small>${count ? ' · 近 100 条内' : ' · 可练习'}</small></span>
        <b>${count ? `${count} 次` : '—'}</b>
      </button>`;
    }).join('');
    refs.allCount.textContent = cfg.nodes.length;
    renderDetail();
    renderMonitor();
    renderLogs();
    draw();
  }

  function draw() {
    const rect = refs.viewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    const compact = window.matchMedia('(max-width: 767px)').matches;
    const positions = layout(cfg, state, width, height, compact);
    refs.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    refs.svg.innerHTML = sceneryHtml(cfg, state, width, height, positions, stats);
    const core = positions.get(cfg.core.id);
    for (const button of refs.nodes.querySelectorAll('[data-sd-node]')) {
      const position = positions.get(button.dataset.sdNode);
      button.hidden = !position;
      if (!position || !core) continue;
      button.dataset.side = button.dataset.sdNode === cfg.core.id ? 'bottom'
        : position.x < core.x ? 'right' : 'left';
      button.style.left = `${position.x.toFixed(2)}px`;
      button.style.top = `${position.y.toFixed(2)}px`;
      button.style.setProperty('--node-scale', clamp(position.depth, .84, 1.12).toFixed(2));
      button.style.zIndex = String(Math.round(20 + position.depth * 10));
    }
  }

  function select(nodeId) {
    state.selected = nodeId;
    for (const button of host.querySelectorAll('[data-sd-node]')) {
      button.setAttribute('aria-pressed', String(button.dataset.sdNode === nodeId));
    }
    renderDetail();
    draw();
  }

  host.addEventListener('click', event => {
    const node = event.target.closest('[data-sd-node]');
    if (node) { select(node.dataset.sdNode); return; }
    if (event.target.closest('[data-sd-practice]')) {
      if (onPractice) onPractice();
      else host.closest('.station-command')?.querySelector('.station-training')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (event.target.closest('[data-sd-zoom-in]')) { state.zoom = clamp(state.zoom + .1, .7, 1.4); draw(); return; }
    if (event.target.closest('[data-sd-zoom-out]')) { state.zoom = clamp(state.zoom - .1, .7, 1.4); draw(); return; }
    if (event.target.closest('[data-sd-reset]')) { state.yaw = 0; state.pitch = 0; state.zoom = 1; draw(); return; }
    if (event.target.closest('[data-sd-all]')) {
      const open = refs.mobile.hidden;
      refs.mobile.hidden = !open;
      refs.all.setAttribute('aria-expanded', String(open));
      return;
    }
    if (event.target.closest('[data-sd-more]')) {
      state.expanded = !state.expanded;
      renderLogs();
    }
  });

  refs.viewport.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    drag = { x: event.clientX, y: event.clientY, yaw: state.yaw, pitch: state.pitch };
    refs.viewport.classList.add('dragging');
    refs.viewport.setPointerCapture(event.pointerId);
  });
  refs.viewport.addEventListener('pointermove', event => {
    if (!drag) return;
    state.yaw = clamp(drag.yaw + (event.clientX - drag.x) * .18, -42, 42);
    state.pitch = clamp(drag.pitch + (event.clientY - drag.y) * .08, -18, 18);
    draw();
  });
  const endDrag = () => {
    drag = null;
    refs.viewport.classList.remove('dragging');
  };
  refs.viewport.addEventListener('pointerup', endDrag);
  refs.viewport.addEventListener('pointercancel', endDrag);

  const observer = new ResizeObserver(() => draw());
  observer.observe(refs.viewport);
  renderData();
  requestAnimationFrame(draw);

  return {
    refresh(next = []) {
      state.history = [...next].sort((a, b) => b.at - a.at);
      renderData();
    },
    destroy() {
      observer.disconnect();
      const replacement = host.cloneNode(false);
      host.replaceWith(replacement);
    },
  };
}

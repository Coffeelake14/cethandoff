// Built-in preset exercises for the reading error-cause lab.
//
// Everything here is original material. Each preset ships with:
//   - a short passage split into addressable sentences (stable ids),
//   - one question with four options and an answer checked against the passage,
//   - the sentence ids that actually support the correct option,
//   - trap metadata for each wrong option (error type + English contrast + hint),
//   - a same-type transfer question on fresh material.
//
// The source label is "原创题 · 原文核对". Presets never call a model; the
// diagnosis is computed locally from this data. Only user-supplied passages go
// through Qoder Cloud Agents. Fixture-only data lives in dev/, never here.

export const ERROR_LABELS = {
  scope_expansion: '范围扩大',
  causal_inversion: '因果倒置',
  attitude_shift: '态度/语气变化',
  detail_mismatch: '细节错配',
  not_supported: '无中生有',
  word_form: '词性或句法不符',
  word_collocation: '搭配不当',
  word_context: '语境不符',
  matching_paraphrase: '段落与陈述不匹配',
  matching_keyword_only: '相似词干扰',
  evidence_insufficient: '证据不足',
  right_answer_wrong_evidence: '答案对但依据不对',
  right_answer_uncertain: '答案对但信心不足',
  none: '无明显错因',
};

export const ERROR_TYPES = [
  'scope_expansion',
  'causal_inversion',
  'attitude_shift',
  'detail_mismatch',
  'not_supported',
  'evidence_insufficient',
  'right_answer_wrong_evidence',
  'right_answer_uncertain',
  'none',
];

export const LAB_SOURCE_LABEL = '原创题 · 原文核对';

const SCREEN_READING_TRANSFER = {
  id: 'transfer-coffee',
  errorType: 'scope_expansion',
  tag: ERROR_LABELS.scope_expansion,
  title: '咖啡与睡眠（同类新材料）',
  level: 'CET4',
  sourceLabel: LAB_SOURCE_LABEL,
  provenance: { kind: 'original', answerBasis: '原文逐句核对', verifiedAt: '2026-11-24' },
  passage: [
    { id: 's1', para: 1, text: 'College students often rely on coffee to stay awake during exam week.' },
    { id: 's2', para: 1, text: 'Recent surveys show that some students drink more than three cups a day.' },
    { id: 's3', para: 1, text: 'Doctors warn that too much caffeine can disturb sleep for many people.' },
    { id: 's4', para: 2, text: 'However, moderate coffee drinking is not harmful to everyone.' },
    { id: 's5', para: 2, text: 'The effect depends on the individual and the amount consumed.' },
  ],
  question: {
    stem: 'According to the passage, which statement about coffee is supported?',
    options: [
      { key: 'A', text: 'Coffee destroys the sleep of all students.' },
      { key: 'B', text: 'Some students consume a large amount of coffee daily.' },
      { key: 'C', text: 'Coffee is harmful to everyone.' },
      { key: 'D', text: 'Doctors recommend at least three cups per day.' },
    ],
    answer: 'B',
  },
  evidence: ['s2'],
  traps: {
    A: {
      type: 'scope_expansion',
      diff: { left: 'some students', right: 'all students' },
      hint: '回到原文核对：喝咖啡较多的是部分学生还是所有学生？',
      explanation: '原文只说部分（some）学生每天喝超过三杯，选项把范围扩大到所有（all）学生，属于范围扩大。',
    },
    C: {
      type: 'scope_expansion',
      diff: { left: '', right: '' },
      hint: '注意 however 之后对“所有人”的限制。',
      explanation: '原文说适量饮用并非对所有人有害，选项反过来说对所有人都有害，扩大了范围。',
    },
    D: {
      type: 'detail_mismatch',
      diff: { left: 'some students', right: 'recommend at least three cups' },
      hint: '医生是在提醒风险，还是在给推荐量？',
      explanation: '原文是调查显示部分学生每天超过三杯，医生警告过量风险；选项把它改写成“医生推荐至少三杯”。',
    },
  },
  correctNote: '原文明确说部分（some）学生每天摄入量较大，与选项 B 一致；s2 是最直接的依据。',
};

const MUSIC_TRANSFER = {
  id: 'transfer-exercise',
  errorType: 'causal_inversion',
  tag: ERROR_LABELS.causal_inversion,
  title: '运动与情绪（同类新材料）',
  level: 'CET4',
  sourceLabel: LAB_SOURCE_LABEL,
  provenance: { kind: 'original', answerBasis: '原文逐句核对', verifiedAt: '2026-11-24' },
  passage: [
    { id: 's1', para: 1, text: 'Many people say that exercise improves their mood.' },
    { id: 's2', para: 1, text: 'In a small study, volunteers who walked for thirty minutes reported feeling calmer afterwards.' },
    { id: 's3', para: 1, text: 'The authors suggested that physical activity may release chemicals that reduce stress.' },
    { id: 's4', para: 2, text: 'The study did not prove that exercise can cure depression.' },
    { id: 's5', para: 2, text: 'People with serious symptoms were advised to seek professional help.' },
  ],
  question: {
    stem: 'What did the small study suggest about exercise?',
    options: [
      { key: 'A', text: 'Reduced stress released chemicals that caused the volunteers to exercise.' },
      { key: 'B', text: 'Physical activity may reduce stress through chemicals.' },
      { key: 'C', text: 'Walking for thirty minutes makes everyone calmer.' },
      { key: 'D', text: 'People with serious symptoms should stop exercising.' },
    ],
    answer: 'B',
  },
  evidence: ['s3'],
  traps: {
    A: {
      type: 'causal_inversion',
      diff: { left: 'chemicals that reduce stress', right: 'Reduced stress released chemicals' },
      hint: '按原文标出运动和压力减轻的先后关系。',
      explanation: '原文说运动可能促成压力减轻，选项反过来称压力减轻促成运动。',
    },
    C: {
      type: 'scope_expansion',
      diff: { left: '', right: '' },
      hint: '研究中报告变平静的是哪一部分人？',
      explanation: '原文只说参与步行实验的志愿者报告更平静，选项扩大到每个人（everyone）。',
    },
    D: {
      type: 'detail_mismatch',
      diff: { left: '', right: '' },
      hint: '对症状严重者的建议是寻求帮助，还是停止运动？',
      explanation: '原文建议症状严重者寻求专业帮助，并没有让他们停止运动。',
    },
  },
  correctNote: '原文的 suggested ... may release chemicals that reduce stress 与选项 B 对应，s3 是依据句。',
};

const ONLINE_COURSE_TRANSFER = {
  id: 'transfer-screens',
  errorType: 'attitude_shift',
  tag: ERROR_LABELS.attitude_shift,
  title: '家长与手机（同类新材料）',
  level: 'CET4',
  sourceLabel: LAB_SOURCE_LABEL,
  provenance: { kind: 'original', answerBasis: '原文逐句核对', verifiedAt: '2026-11-24' },
  passage: [
    { id: 's1', para: 1, text: 'At first, many parents worried that smartphones would distract their children.' },
    { id: 's2', para: 1, text: 'Some schools even asked families to limit screen time at home.' },
    { id: 's3', para: 1, text: 'In recent years, however, a growing number of parents have begun to see both benefits and risks.' },
    { id: 's4', para: 2, text: 'They now value apps that help children learn, while still setting daily limits.' },
    { id: 's5', para: 2, text: 'Most parents agree that balance matters more than total avoidance.' },
  ],
  question: {
    stem: "How have many parents' views on smartphones changed?",
    options: [
      { key: 'A', text: 'They now believe smartphones are completely harmless.' },
      { key: 'B', text: 'They remain strongly opposed to any screen use.' },
      { key: 'C', text: 'Many see learning benefits but still set limits.' },
      { key: 'D', text: 'They think children should use smartphones without any rules.' },
    ],
    answer: 'C',
  },
  evidence: ['s3', 's4', 's5'],
  traps: {
    A: {
      type: 'scope_expansion',
      diff: { left: 'both benefits and risks', right: 'completely harmless' },
      hint: '原文说的是只看到好处，还是好处与风险并存？',
      explanation: '原文说家长同时看到好处和风险，选项却只保留好处并说成完全无害，把“利弊并存”扩大成“只有益处”。',
    },
    B: {
      type: 'attitude_shift',
      diff: { left: 'have begun to see', right: 'remain strongly opposed' },
      hint: 'in recent years, however 之后态度有没有变化？',
      explanation: '原文用 in recent years, however 表明态度已经变化，选项说仍然强烈反对，忽略了时间线的转变。',
    },
    D: {
      type: 'not_supported',
      diff: { left: 'still setting daily limits', right: 'without any rules' },
      hint: '家长在认可学习类应用的同时，还保留了什么做法？',
      explanation: '原文说家长仍会设置每日限制，选项却说完全不设规则；原文没有支持“无需任何规则”的说法。',
    },
  },
  correctNote: 's3 表明家长同时看到益处与风险，s4 补充他们仍设每日限制，与选项 C 一致。',
};

export const LAB_PRESETS = [
  {
    id: 'screen-reading',
    level: 'CET4',
    sourceLabel: LAB_SOURCE_LABEL,
    provenance: { kind: 'original', answerBasis: '原文逐句核对', verifiedAt: '2026-11-24' },
    tag: ERROR_LABELS.scope_expansion,
    errorType: 'scope_expansion',
    title: '屏幕阅读真的更差吗？',
    blurb: '训练识别 some / all 这类数量范围被放大的选项。',
    passage: [
      { id: 's1', para: 1, text: 'Many students now read their course materials on screens rather than on paper.' },
      { id: 's2', para: 1, text: 'At first glance, digital reading appears to save both money and time.' },
      { id: 's3', para: 1, text: 'Yet a number of studies suggest that screens may be less effective for deep comprehension.' },
      { id: 's4', para: 2, text: 'In one experiment, researchers asked students to read the same article on paper or on a tablet.' },
      { id: 's5', para: 2, text: 'Some of the students who used tablets reported feeling more distracted by notifications and links.' },
      { id: 's6', para: 2, text: 'Those readers often paused to check messages, which broke their concentration.' },
      { id: 's7', para: 3, text: 'The researchers were careful not to claim that paper is always better.' },
      { id: 's8', para: 3, text: 'For quick scanning or searching, a screen is clearly more convenient.' },
      { id: 's9', para: 3, text: 'The real difference seems to lie in how we read, not only in what we read from.' },
    ],
    question: {
      stem: 'What can we learn about screen reading from the passage?',
      options: [
        { key: 'A', text: "Screens always harm students' concentration." },
        { key: 'B', text: 'Some tablet readers were more easily distracted.' },
        { key: 'C', text: 'Paper reading is always more efficient than screen reading.' },
        { key: 'D', text: 'Notifications make all reading impossible.' },
      ],
      answer: 'B',
    },
    evidence: ['s5', 's6'],
    traps: {
      A: {
        type: 'scope_expansion',
        diff: { left: 'Some', right: 'always' },
        hint: '回到原文核对：受影响的是部分学生还是所有学生？',
        explanation: '原文只说部分（Some）平板读者更容易分心，选项把范围扩大到所有（always）学生，属于范围扩大。',
      },
      C: {
        type: 'scope_expansion',
        diff: { left: '', right: '' },
        hint: '原文是否说纸质阅读在任何情况下都更高效？',
        explanation: '原文只说屏幕对深度理解可能较弱，并承认快速浏览时屏幕更方便，选项夸大为 always，属于范围扩大。',
      },
      D: {
        type: 'scope_expansion',
        diff: { left: 'Some', right: 'all reading impossible' },
        hint: '原文提到的干扰是否严重到让所有阅读都无法进行？',
        explanation: '原文仅说部分读者被通知打断注意力，并未说所有阅读都无法进行，选项把影响放大到全部。',
      },
    },
    correctNote: 's5 明确指出部分平板读者更容易分心，s6 补充他们因查看消息而中断专注，与选项 B 对应。',
    transfer: SCREEN_READING_TRANSFER,
  },
  {
    id: 'music-anxiety',
    level: 'CET4',
    sourceLabel: LAB_SOURCE_LABEL,
    provenance: { kind: 'original', answerBasis: '原文逐句核对', verifiedAt: '2026-11-24' },
    tag: ERROR_LABELS.causal_inversion,
    errorType: 'causal_inversion',
    title: '音乐让你更聪明，还是更放松？',
    blurb: '训练区分“降低焦虑从而帮助专注”与“直接提高智力”的因果偷换。',
    passage: [
      { id: 's1', para: 1, text: 'Some students believe that listening to music makes them study more efficiently.' },
      { id: 's2', para: 1, text: 'In a recent study, students who felt anxious performed better when soft music was played.' },
      { id: 's3', para: 1, text: 'The researchers explained that the music reduced anxiety, which in turn helped attention.' },
      { id: 's4', para: 2, text: 'They did not find that music itself increased intelligence or memory.' },
      { id: 's5', para: 2, text: 'Students who were already calm showed little change.' },
    ],
    question: {
      stem: 'Why did some anxious students perform better with music?',
      options: [
        { key: 'A', text: 'Improved attention was what made the music reduce anxiety.' },
        { key: 'B', text: 'Music reduced their anxiety and thus helped attention.' },
        { key: 'C', text: 'Calm students needed music most.' },
        { key: 'D', text: 'Music increased their memory capacity.' },
      ],
      answer: 'B',
    },
    evidence: ['s3'],
    traps: {
      A: {
        type: 'causal_inversion',
        diff: { left: 'reduced anxiety', right: 'Improved attention' },
        hint: '回到原文找出焦虑减轻和注意力改善的先后关系。',
        explanation: '原文说音乐先减轻焦虑，焦虑减轻再帮助注意力。选项倒转了后两者的因果关系。',
      },
      C: {
        type: 'detail_mismatch',
        diff: { left: '', right: '' },
        hint: '原文里本来平静的学生发生了什么变化？',
        explanation: '原文说本已平静的学生变化很小，选项反过来说他们最需要音乐，属于细节错配。',
      },
      D: {
        type: 'detail_mismatch',
        diff: { left: 'reduced anxiety', right: 'increased their memory' },
        hint: '原文对“记忆提高”的说法是肯定还是否定？',
        explanation: '原文明确说没有发现音乐提高智力或记忆，选项却说记忆容量提高，与原文细节相反。',
      },
    },
    correctNote: 's3 说明音乐降低焦虑、进而帮助注意力，与选项 B 的因果链一致。',
    transfer: MUSIC_TRANSFER,
  },
  {
    id: 'online-courses',
    level: 'CET4',
    sourceLabel: LAB_SOURCE_LABEL,
    provenance: { kind: 'original', answerBasis: '原文逐句核对', verifiedAt: '2026-11-24' },
    tag: ERROR_LABELS.attitude_shift,
    errorType: 'attitude_shift',
    title: '老师们对网课的态度变了吗？',
    blurb: '训练抓住 however / over time 标记的态度转向，而不是停在最初印象。',
    passage: [
      { id: 's1', para: 1, text: 'When online courses first appeared, many teachers were skeptical.' },
      { id: 's2', para: 1, text: 'They worried that students would lose the direct contact of a classroom.' },
      { id: 's3', para: 1, text: 'Over time, however, a number of teachers have changed their minds.' },
      { id: 's4', para: 2, text: 'They now appreciate the flexibility that online tools offer.' },
      { id: 's5', para: 2, text: 'Still, most agree that face-to-face discussion remains valuable.' },
    ],
    question: {
      stem: "How have many teachers' attitudes toward online courses changed?",
      options: [
        { key: 'A', text: 'They have become completely opposed to online courses.' },
        { key: 'B', text: 'They remain as skeptical as they were at the beginning.' },
        { key: 'C', text: 'Many now value online tools while still respecting face-to-face discussion.' },
        { key: 'D', text: 'They believe online courses should replace classrooms entirely.' },
      ],
      answer: 'C',
    },
    evidence: ['s3', 's4', 's5'],
    traps: {
      A: {
        type: 'attitude_shift',
        diff: { left: 'now appreciate', right: 'completely opposed' },
        hint: '注意 however 之后态度发生了什么变化。',
        explanation: '原文说许多老师已经改变看法、开始认可灵活性，选项却说完全反对，态度方向相反。',
      },
      B: {
        type: 'attitude_shift',
        diff: { left: 'changed their minds', right: 'remain as skeptical' },
        hint: '原文的时间线是过去与现在对比。',
        explanation: '原文用 Over time, however 表示态度已经改变，选项说仍然和最初一样怀疑，忽略了态度转向。',
      },
      D: {
        type: 'not_supported',
        diff: { left: 'face-to-face discussion remains valuable', right: 'replace classrooms entirely' },
        hint: '原文对线下讨论的最终态度是什么？',
        explanation: '原文只说面对面讨论仍有价值，没有主张在线课程完全取代课堂，选项属于无中生有。',
      },
    },
    correctNote: 's3 表明态度已改变，s4 说现在认可灵活性，s5 补充仍重视面对面讨论，与选项 C 对应。',
    transfer: ONLINE_COURSE_TRANSFER,
  },
];

// 实际可练习题量：每个预置题及其 transfer 题各计一题。
export const LAB_ITEM_COUNT = LAB_PRESETS.reduce(
  (count, preset) => count + 1 + (preset.transfer ? 1 : 0),
  0,
);

function cet6Question({ id, title, type, passages, stem, answers, evidence, hint, explanation }) {
  return {
    id, title, level: 'CET6', errorType: type, tag: ERROR_LABELS[type], blurb: hint,
    passage: passages.map((text, i) => ({ id: `s${i + 1}`, para: i < 2 ? 1 : 2, text })),
    question: { stem, answer: 'B', options: answers.map((text, i) => ({ key: 'ABCD'[i], text })) },
    evidence: [`s${evidence}`],
    traps: { A: { type, hint, explanation, diff: { left: '', right: '' } } },
    correctNote: explanation,
  };
}

const CET6_PRESETS = [
  {
    id: 'cet6-feedback', title: '公开同行评议真的更好吗？', type: 'scope_expansion',
    passages: [
      'Several journals have experimented with publishing reviewers’ reports alongside accepted articles.',
      'While early-career authors in two disciplines reported that the extra transparency helped them interpret revisions, researchers warned that the finding could not be applied to every field.',
      'In fields with small communities, reviewers may soften their criticisms when they expect their identities to be inferred.',
      'The editors suggested comparing the effects before expanding the policy.',
    ],
    stem: 'What does the author say about the benefits of open peer review?',
    answers: ['It benefits authors in every academic field.', 'Its reported benefits were limited to authors in particular disciplines.', 'It should be dropped in all small fields.', 'It prevents reviewers from being identified.'],
    evidence: 2, hint: '留意研究结果适用的学科范围。', explanation: '原文只谈两个学科中的受访者，不能推广到所有学科。',
    transfer: {
      id: 'cet6-transfer-office', title: '弹性办公的试点结果', type: 'scope_expansion',
      passages: ['A trial allowed staff in three departments to choose where to work.', 'Only teams with predictable schedules reported an improvement in coordination.', 'The company postponed a general rollout.'],
      stem: 'Which outcome is supported by the trial?',
      answers: ['Coordination improved across the entire company.', 'Teams with predictable schedules reported better coordination.', 'No department reported a benefit.', 'The policy was introduced company-wide.'],
      evidence: 2, hint: '原文的结果属于哪些团队？', explanation: '改善只出现在日程可预期的团队。',
    },
  },
  {
    id: 'cet6-canopy', title: '树荫为什么让街道更凉？', type: 'causal_inversion',
    passages: ['The city added trees along its most exposed streets.', 'The new canopy reduced surface temperatures by blocking direct sunlight.', 'Lower temperatures encouraged more residents to walk at midday.', 'The study followed the same streets for two summers.'],
    stem: 'Why did more residents walk at midday?',
    answers: ['Increased walking was what lowered temperatures.', 'A cooler street environment made walking more comfortable.', 'The study required residents to walk.', 'New traffic rules blocked the routes.'],
    evidence: 3, hint: '核对街道变凉和步行增多的先后。', explanation: '凉爽先发生，步行增加是随后观察到的结果。',
    transfer: {
      id: 'cet6-transfer-storage', title: '图书馆的小型预约试点', type: 'causal_inversion',
      passages: ['The library introduced advance reservations for its workshops.', 'Knowing the numbers in advance allowed staff to prepare the right amount of material.', 'As a result, fewer supplies were wasted.'],
      stem: 'What explains the decline in waste?',
      answers: ['Using fewer supplies caused staff to launch reservations.', 'Reservations told staff how much material to prepare.', 'The workshops attracted no visitors.', 'The library eliminated printed materials.'],
      evidence: 2, hint: '先发生的是预约还是浪费下降？', explanation: '预约提供人数信息，备料更准才减少浪费。',
    },
  },
  {
    id: 'cet6-records', title: '研究公开的数据该留多久？', type: 'attitude_shift',
    passages: ['The author once assumed that research data should remain permanently available.', 'After seeing a team struggle to honour participants’ consent, she began to reconsider.', 'She now favours time-limited public access when the data pose a privacy risk.', 'For non-sensitive datasets, she still supports long-term preservation.'],
    stem: 'How did the author’s position change?',
    answers: ['She continued to favour permanent public access for every dataset.', 'She came to support limits on public access for sensitive data.', 'She now rejects all efforts to preserve data.', 'She abandoned the value of sharing research.'],
    evidence: 3, hint: '用 once 和 now 区分观点。', explanation: '作者从一律长期公开，转为对敏感数据限制公开时间。',
    transfer: {
      id: 'cet6-transfer-peer', title: '小组展示应该如何评分？', type: 'attitude_shift',
      passages: ['At first, the instructor preferred one grade for the entire group.', 'After observing unequal participation, she changed the system.', 'She now combines a shared grade with a short individual assessment.'],
      stem: 'What is the instructor’s position now?',
      answers: ['She still wants a single grade based entirely on group work.', 'She wants to consider both group performance and individual work.', 'She wants to eliminate group presentations.', 'She only grades students who speak first.'],
      evidence: 3, hint: '关注 now 引出的新做法。', explanation: '最终采用小组共用分数和个人分数相结合的方式。',
    },
  },
].map(item => ({ ...cet6Question(item), transfer: cet6Question(item.transfer) }));

export function presetsForLevel(level) {
  return level === 'CET6' ? CET6_PRESETS : LAB_PRESETS;
}

export function findPreset(id) {
  return LAB_PRESETS.find(p => p.id === id) || CET6_PRESETS.find(p => p.id === id) || null;
}

export function presetCard(preset) {
  return {
    id: preset.id,
    level: preset.level,
    tag: preset.tag,
    title: preset.title,
    blurb: preset.blurb,
  };
}

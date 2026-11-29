export const WRITING_TASKS = {
  CET4: {
    title: '新生是否应该参加同伴辅导？',
    prompt: 'Your university plans to offer peer tutoring to first-year students. Explain whether you would recommend taking part and support your view with examples.',
    min: 120, max: 180,
  },
  CET6: {
    title: '怎样让小组作业的评分更公平？',
    prompt: 'Discuss how a university can balance shared achievement and individual contributions when it assesses group projects. Use examples to support your proposal.',
    opening: 'A fair assessment should recognise both the work of a team and the contributions of its members.',
    min: 150, max: 200,
  },
};

const banked = {
  CET4: {
    title: 'Repair cafés',
    passage: 'Many towns now offer regular sessions where volunteers help people fix everyday objects. The meetings are often held in a [1] library. Visitors can bring lamps, toys, or small household items and [2] help at no charge. The aim is to [3] the amount of waste a town produces. Volunteers first check whether an item can be repaired [4]. They then [5] what went wrong and invite the owner to join in. This approach helps visitors [6] confidence rather than simply leave with a working object. The sessions also [7] neighbours who might otherwise never meet. Some cafés keep a record of the most [8] faults and use it to plan short lessons. When spare parts are needed, visitors are encouraged to [9] them from unwanted goods. Even a simple repair can make someone more [10] to fix another item at home.',
    choices: ['safely', 'community', 'patient', 'recover', 'likely', 'reduce', 'common', 'explain', 'separate', 'obtain', 'gain', 'attract', 'compare', 'nearly', 'replace'],
    answers: ['community', 'obtain', 'reduce', 'safely', 'explain', 'gain', 'attract', 'common', 'recover', 'likely'],
    hints: ['名词 library 前说明场所类型。', 'bring 与 obtain 是并列动作。', 'the amount of waste 是后面的受词。', '副词修饰被动形式 be repaired。', 'what went wrong 是 explain 的宾语。', 'gain confidence 是固定搭配。', '主语 sessions，受词 neighbours。', 'most 后接形容词修饰 faults。', '从废弃商品中回收零件。', 'more likely to do 表示更有可能。'],
  },
  CET6: {
    title: 'Measuring urban heat',
    passage: 'Urban heat maps are increasingly used to [1] where cities should invest in shade. But a map made on a single afternoon can [2] how temperatures actually change. Researchers now combine readings collected at [3] intervals with information about the shapes of buildings. The method makes it possible to [4] between neighbourhoods that are always warm and those that heat up only briefly. Residents may [5] their routines to avoid crowded or exposed locations, so the busiest route is not necessarily the most comfortable one. Combining street-level observations with public records can also reveal the [6] effects of small changes, such as adding trees to a series of stops. Officials need to decide whether the evidence is [7] enough to justify permanent construction. To improve comparability, the team used a [8] protocol across all districts and published the instruments’ accuracy. It also documented the conditions under which the model might [9] rather than present the results as equally reliable everywhere. The evidence helps planners decide where a [10] trial is worthwhile.',
    choices: ['misrepresent', 'cumulative', 'consistent', 'temporary', 'infer', 'regular', 'vague', 'distinguish', 'strong', 'scatter', 'fail', 'adapt', 'conceal', 'invisible', 'vulnerable'],
    answers: ['infer', 'misrepresent', 'regular', 'distinguish', 'adapt', 'cumulative', 'strong', 'consistent', 'fail', 'temporary'],
    hints: ['用于推断在哪里优先投资。', '单次观测可能误表持续变化。', '形容词修饰 intervals。', 'distinguish between 表示区分两类。', '据外部环境调整日常行为。', '多处小改变叠加产生的效果。', '证据强度是否足以支持永久建设。', '各区采用一致的观测流程。', '记录模型可能失效的条件。', '与上文 permanent construction 相对。'],
  },
};

const matching = {
  CET4: {
    title: 'How a neighbourhood library grew',
    passages: [
      'A group of residents opened a lending room in a former bakery. They began with one hundred books borrowed from their own homes. For the first month there was no membership fee.',
      'The trustees soon discovered that opening during office hours kept many working residents away. They arranged one evening session each week and asked volunteers to share the rota.',
      'A primary school wanted books that could travel between classrooms. Rather than requiring each pupil to visit the room, the library assembled boxes of books for teachers to collect.',
      'Some visitors found it difficult to locate books in a second language. A retired teacher created colour labels and began a monthly reading group for adults learning English.',
      'When the library switched to digital registration, one person could enter a family’s details in minutes. Staff kept paper forms for people who preferred to sign up in person.',
      'The local council offered money for shelves but required the trustees to explain how those shelves would be used. After comparing demand across sections, the team allocated most of the space to children’s books.',
      'At first the volunteers counted only the number of loans. A short survey later revealed that many users came for a quiet place to read or to meet someone they knew.',
      'The group considered opening a second branch. It decided to lend pop-up racks to other venues first, so it could find out which neighbourhoods most wanted a permanent space.',
      'To cover a rise in electricity costs, the trustees later introduced a small fee for replacing lost membership cards. People who could not afford it could ask to have the charge waived. The fee applied only to replacement cards, and existing members continued to borrow books without paying per loan.',
      'A local carpenter offered old furniture after a shop closed, but the tables were too large for the landing. The volunteers agreed to take two small desks instead. They did not apply for funding for the desks because the carpenter also offered to deliver them without charge.',
      'Teachers visited the lending room for an evening workshop on reading aloud. They watched a demonstration and shared ideas about how to keep a class engaged. The organisers handed out a list of suggested titles, but the books used during the demonstration stayed at the library.',
      'In spring the council asked users to comment on the branch’s new signs. Most respondents were happy with the lettering, though several wanted the opening hours printed in a larger typeface. The survey focused entirely on signs and did not include questions about why people used the library.',
    ],
    questions: [
      ['Users first had access without paying a fee.', 'A'],
      ['An evening session made the room easier for people with jobs to visit.', 'B'],
      ['Teachers could take collections back to their students.', 'C'],
      ['A former teacher made it easier to locate resources in another language.', 'D'],
      ['Digital sign-up was introduced alongside a paper option.', 'E'],
      ['Funding for furniture came with a request for a plan.', 'F'],
      ['A survey showed that borrowing was only one reason people visited.', 'G'],
      ['Temporary displays helped assess interest in a second branch.', 'H'],
      ['The first collection mainly came from the founders’ own homes.', 'A'],
      ['Demand led to a decision to give more space to books for children.', 'F'],
    ],
  },
  CET6: {
    title: 'What makes a dataset useful?',
    passages: [
      'Publishing measurements can make a study easier to inspect, but raw numbers rarely explain how they were produced. A dataset can be technically accessible while remaining difficult to interpret. To make each number meaningful, users need a description of when and how it was collected.',
      'The project introduced a short record alongside every file. It covered the equipment, the dates and any intentional exclusions. Researchers could compare two files and discover that their apparent disagreement came from using different definitions.',
      'Information judged harmless in isolation can sometimes identify a person when joined with a second source. The team kept a restricted version for legitimate follow-up work and removed unnecessary detail from the public edition.',
      'A group of volunteers attempted to reproduce a published graph. They discovered that a change in a software library changed the default calculation. The project began recording the exact software versions used for analyses.',
      'Documentation can become stale when different people edit it in different places. The team put dataset notes and analysis scripts in the same version history. Each published release now links to the exact notes that were current at the time.',
      'Some fields could not be filled because equipment failed during collection. The team used different codes for unavailable readings and for observations that were genuinely zero. This allowed analysts to choose a suitable method for each case.',
      'A public portal increased downloads but did not reveal whether people had actually reused any files. The researchers began inviting users to share examples of work based on the data. This provided stronger evidence about its value.',
      'Instead of releasing every dataset at once, the institution began with two carefully documented sets. Feedback from teachers and researchers helped it find which explanations were missing before the scheme was expanded.',
      'The editors supplied several file formats for the convenience of readers. Converting a table to a spreadsheet often simplified the display on small screens, but could also remove formatting. To check that the converted files retained all the data, an editor counted the rows and compared their headings before publication.',
      'One institution asked users to register before downloading a very large public file. Registration helped the team handle requests about bandwidth and broken links. Anyone could register, and the registration process did not provide access to the restricted version of the dataset.',
      'A software update introduced a dashboard for visualising missing values. Its authors compared the dashboard with the original display and found that the appearance had changed while the underlying calculation remained the same. They added a note for readers who preferred to use the previous visual layout.',
      'The university asked teachers to comment on a redesigned landing page. Their comments helped the team make the menu clearer, but the entire dataset was already online when the page was tested. The new design did not determine when files would become available or which files would be released.',
    ],
    questions: [
      ['Identical-looking figures can be interpreted correctly only with information about their collection.', 'A'],
      ['Different meanings assigned to the same term explained an apparent conflict.', 'B'],
      ['Combining separate records can expose details about individuals.', 'C'],
      ['An adjustment to a program’s defaults affected a result.', 'D'],
      ['Each release points to the documentation that belonged to that version.', 'E'],
      ['A missing observation and a measured zero are marked separately.', 'F'],
      ['Number of downloads alone did not demonstrate meaningful use.', 'G'],
      ['The organisation sought feedback on a small release before expanding.', 'H'],
      ['Volunteers helped identify a source of variation in reproducing a chart.', 'D'],
      ['Some detailed data are available through a restricted process.', 'C'],
    ],
  },
};

export const READING_TYPES = {
  careful: '仔细阅读',
  banked: '选词填空',
  matching: '长篇阅读匹配',
};

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const wordClasses = {
  CET4: ['adv', 'noun', 'adj/noun', 'verb', 'adj/adv', 'verb', 'adj/noun', 'verb', 'adj/verb', 'verb', 'verb/noun', 'verb', 'verb', 'adv', 'verb'],
  CET6: ['verb', 'adj', 'adj', 'adj', 'verb', 'adj/noun', 'adj', 'verb', 'adj', 'verb/noun', 'verb/noun', 'verb', 'verb', 'adj/noun', 'adj'],
};
const wordSlots = {
  CET4: ['noun/adj', 'verb', 'verb', 'adv', 'verb', 'verb', 'verb', 'adj', 'verb', 'adj'],
  CET6: ['verb', 'verb', 'adj', 'verb', 'verb', 'adj', 'adj', 'adj', 'verb', 'adj'],
};
const wordSkills = {
  CET4: [0, 0, 2, 0, 0, 1, 2, 0, 2, 1],
  CET6: [2, 2, 0, 1, 2, 2, 2, 2, 2, 2],
};
const wordErrors = ['word_form', 'word_collocation', 'word_context'];
const wordHints = [
  '先根据空格前后结构判断词性和语法作用，再回词库筛选。',
  '把空格和前后关键词放在一起读，核对固定搭配或句型。',
  '读完整句及其上下文，核对句意、逻辑方向和指代。',
];
const matchingDetails = {
  CET4: [
    [2, 'without paying a fee', 'no membership fee'],
    [1, 'people with jobs', 'working residents', 0],
    [1, 'take collections back', 'boxes of books for teachers to collect', 0],
    [1, 'a former teacher', 'A retired teacher', 0],
    [1, 'a paper option', 'kept paper forms', 0],
    [0, 'with a request for a plan', 'required the trustees to explain how those shelves would be used'],
    [1, 'only one reason', 'a quiet place to read or to meet someone they knew'],
    [1, 'temporary displays', 'lend pop-up racks'],
    [1, 'founders’ own homes', 'their own homes', 0],
    [1, 'give more space', 'allocated most of the space'],
  ],
  CET6: [
    [2, 'information about their collection', 'when and how it was collected'],
    [2, 'different meanings', 'different definitions'],
    [0, 'combining separate records', 'joined with a second source'],
    [1, 'a program’s defaults', 'the default calculation'],
    [2, 'documentation that belonged to that version', 'the exact notes that were current at the time'],
    [1, 'a measured zero', 'observations that were genuinely zero'],
    [0, 'number of downloads alone', 'increased downloads but did not reveal'],
    [1, 'feedback on a small release', 'Feedback from teachers and researchers', 0],
    [1, 'a source of variation', 'changed the default calculation', 0],
    [1, 'a restricted process', 'a restricted version for legitimate follow-up work'],
  ],
};
const matchingNearMisses = {
  CET4: {
    0: ['I', 'I 段也提到费用，但讨论的是后期补卡费。题干问最初能否免费使用。'],
    5: ['J', 'J 段也提到家具，但家具是捐赠的。题干问的是附带提交计划条件的资助。'],
    2: ['K', 'K 段也提到教师和书，但教师带走的是书单。题干说教师可以把成套书带回课堂。'],
    6: ['L', 'L 段也有调查，但调查对象是标识和字号。题干问的是到访目的。'],
  },
  CET6: {
    0: ['I', 'I 段讨论文件的显示格式，题干问能否理解数字的采集过程。'],
    9: ['J', 'J 段的公开文件注册面向所有人，题干问的是详细数据的受限访问。'],
    3: ['K', 'K 段的软件更新只改变显示，题干要求程序默认值改变了计算结果。'],
    7: ['L', 'L 段的教师反馈发生在数据全部公开后，题干要求先收集反馈，再扩大发布。'],
  },
};

const wordTransfer = {
  CET4: [
    ['At a [1] market, farmers sell produce grown in nearby villages.', ['local', 'locally', 'locate', 'location'], 0, '名词 market 前需要形容词，说明市场的性质。'],
    ['The team had to [1] permission before it could use the hall.', ['borrow', 'obtain', 'arrive', 'deliver'], 1, 'obtain permission 表示取得许可。'],
    ['The council added more bins to [1] the amount of litter left on park paths.', ['measure', 'store', 'reduce', 'display'], 2, '增设垃圾桶的目标是减少留在步道上的垃圾。'],
    ['The fragile cups were packed [1] before being sent by post.', ['careful', 'care', 'caring', 'carefully'], 3, '副词修饰 were packed，说明包装的方式。'],
    ['The map will [1] visitors where the new entrance is.', ['show', 'visible', 'visibly', 'view'], 0, 'will 后接动词原形，show sb. where… 表示指明位置。'],
    ['The club asked members to [1] part in the weekend event.', ['hold', 'take', 'receive', 'make'], 1, 'take part in 是固定搭配，表示参与。'],
    ['The bakery put its ovens behind glass to [1] curious customers.', ['prevent', 'replace', 'attract', 'record'], 2, '透明设计用来吸引好奇的顾客。'],
    ['The most [1] complaint was that the room was too cold.', ['frequency', 'frequently', 'frequented', 'frequent'], 3, '形容词 frequent 修饰名词 complaint。'],
    ['Staff will [1] reusable fabrics from the donated clothes before recycling the rest.', ['recover', 'lend', 'hide', 'consume'], 0, '先回收可用的布料，再处理其余衣服。'],
    ['Cyclists are more [1] to wear lights when it gets dark early.', ['easily', 'likely', 'visible', 'often'], 1, 'more likely to do 表示更可能做某事，句子描述普遍趋势。'],
  ],
  CET6: [
    ['Analysts combined several years of data to [1] whether the change was seasonal.', ['infer', 'prescribe', 'attribute', 'restrict'], 0, '由多年的数据推断变化是否具有季节性。'],
    ['If responses from night workers are omitted, the survey may [1] how the policy affects the workforce.', ['verify', 'misrepresent', 'clarify', 'justify'], 1, '遗漏夜班员工会误表政策的影响。'],
    ['Samples were collected at [1] intervals to capture changes throughout the day.', ['regularly', 'regulation', 'regular', 'regulate'], 2, '名词 intervals 需要形容词修饰。'],
    ['The review must [1] between delays in reporting and genuine changes in demand.', ['interfere', 'negotiate', 'translate', 'distinguish'], 3, 'distinguish between 表示区分两种情况。'],
    ['Small retailers may [1] their opening hours as travel patterns change.', ['adapt', 'duplicate', 'abandon', 'conceal'], 0, '根据出行模式调整营业时间。'],
    ['Each fee looks minor on its own, but their [1] effect can be substantial.', ['isolated', 'cumulative', 'occasional', 'immediate'], 1, '多个费用叠加产生累计影响。'],
    ['The signal was too [1] to be detected outside the laboratory, even with sensitive equipment.', ['obvious', 'robust', 'weak', 'stable'], 2, '灵敏仪器仍无法在实验室外探测到，说明信号弱。'],
    ['All teams followed a [1] procedure so that results from different sites could be compared.', ['flexible', 'secret', 'variable', 'consistent'], 3, '程序一致才有利于跨地点比较。'],
    ['The new filter may [1] when fine dust clogs the inlet and stops the airflow.', ['fail', 'stabilise', 'improve', 'adapt'], 0, '进气口堵塞、气流停止时，过滤器可能失效。'],
    ['The proposed closure is [1]: the road will reopen after the inspection.', ['permanent', 'temporary', 'indefinite', 'gradual'], 1, '检查后重新开放，说明封路是临时的。'],
  ],
};

const matchTransfer = {
  CET4: [
    ['The first workshop could be attended free of charge.', 'Organisers did not charge anyone for the opening class.', 'Later classes were held in a room provided by the council.'],
    ['The new timetable helped staff who worked mornings.', 'A late session meant morning-shift staff could finally attend.', 'The manager printed the schedule on larger paper.'],
    ['Coaches brought equipment directly to participants.', 'Sports instructors delivered bags of equipment to each team.', 'Players could also reserve a space online.'],
    ['A teacher who had stopped working created a bilingual guide.', 'A retired tutor wrote the handbook in two languages.', 'Translation students helped distribute the handbook.'],
    ['In-person registration was still available after a website launched.', 'People could continue to sign up at the desk when online booking began.', 'The website listed every class and its timetable.'],
    ['The donation depended on the organisers providing a budget.', 'The sponsor promised funds once the team showed how the money would be spent.', 'The team thanked everyone who had donated before.'],
    ['A questionnaire uncovered reasons beyond gaining a qualification.', 'Survey responses showed that some learners came to meet people, as well as to earn a certificate.', 'The centre scheduled another assessment in July.'],
    ['A short trial was used to test interest in a permanent service.', 'The team ran a temporary bike station to see whether there was demand for a lasting one.', 'The existing permanent bike station needed a new roof.'],
    ['The original tools were supplied by the volunteers themselves.', 'Volunteers initially brought their own tools from home.', 'A shop offered a discount on tools bought later.'],
    ['A popular activity was given a larger share of the building.', 'Because demand was high, the club set aside most of the space for music classes.', 'Music teachers also arranged an outdoor concert.'],
  ],
  CET6: [
    ['The method of collection was needed to make sense of the readings.', 'Without knowing how the instruments sampled the water, users could not interpret the figures.', 'The figures were available in several file formats.'],
    ['A discrepancy arose from incompatible definitions.', 'Two reports counted different households because they defined residency differently.', 'The reports appeared in different months.'],
    ['Linking information sources made anonymity harder to preserve.', 'Combining the travel logs with a public register could reveal who took each trip.', 'Individual logs were easy to download.'],
    ['A revision to an automatic setting changed the output.', 'An update altered the program’s default rounding rule and shifted the plotted values.', 'Researchers published the updated graph as a larger image.'],
    ['Readers can retrieve the notes used for a specific edition.', 'An archived link accompanies each edition and opens the documentation in effect at release.', 'The current documentation is revised twice per year.'],
    ['The data distinguish a failed measurement from an actual zero.', 'A separate flag identifies sensor failures, while a recorded zero remains a valid value.', 'Some sensors were moved to a different site.'],
    ['A widely distributed report had no clear evidence of further use.', 'The team recorded many downloads but found no evidence that readers had applied the results.', 'The team offered several versions of the report.'],
    ['The authors gathered comments on a pilot before scaling up.', 'The editors released a small sample, revised it after reader feedback and then expanded the project.', 'The full release was announced on a public website.'],
    ['A replication attempt exposed why two charts differed.', 'Independent researchers reconstructed the diagram and traced the discrepancy to a changed scale.', 'The original chart was later printed in a report.'],
    ['Access to the complete records was limited to approved projects.', 'The full archive was available only to applicants whose research plans passed review.', 'The public archive listed all available categories.'],
  ],
};

function makeWordTransfer(level, index) {
  const [text, words, correct, correctNote] = wordTransfer[level][index];
  return {
    id: `banked-${level}-transfer-${index + 1}`, level, title: '新语境补全', tag: READING_TYPES.banked,
    passage: [{ id: 's1', para: 1, text }], evidence: ['s1'], correctNote,
    question: {
      stem: '请选择最适合空格 [1] 的词。',
      options: words.map((word, i) => ({ key: letters[i], text: word })),
      answer: letters[correct],
    },
    traps: Object.fromEntries(words.map((_, i) => [letters[i], {
      type: wordErrors[wordSkills[level][index]], hint: wordHints[wordSkills[level][index]],
    }])),
  };
}

function makeWordPresets(level) {
  const item = banked[level];
  const passage = item.passage.split(/(?<=\.) /).map((text, i) => ({ id: `s${i + 1}`, para: 1, text }));
  const options = item.choices.map((text, i) => ({ key: letters[i], text }));
  return item.answers.map((word, i) => {
    const answerIndex = item.choices.indexOf(word);
    const skill = wordSkills[level][i];
    const correctNote = item.hints[i];
    const sentence = passage.find(s => s.text.includes(`[${i + 1}]`));
    return {
      id: `banked-${level}-${i + 1}`, level, title: item.title, tag: READING_TYPES.banked, number: i + 1,
      blurb: sentence.text,
      passage, evidence: [sentence.id],
      question: { stem: `第 ${i + 1} 空 [${i + 1}] 应填哪个词？`, options, answer: letters[answerIndex] },
      correctNote, errorType: wordErrors[skill],
      traps: Object.fromEntries(options.filter(option => option.key !== letters[answerIndex]).map(option => {
        const wrongIndex = letters.indexOf(option.key);
        const possibilities = wordClasses[level][wrongIndex].split('/');
        const wrongClass = !wordSlots[level][i].split('/').some(part => possibilities.includes(part));
        const cause = wrongClass ? 0 : skill === 1 ? 1 : 2;
        return [option.key, {
          type: wordErrors[cause], hint: wordHints[cause],
          explanation: wrongClass ? `所选词在本题所用的词义下无法承担空格要求的语法作用。${correctNote}` : correctNote,
        }];
      })),
      transfer: makeWordTransfer(level, i),
    };
  });
}

function makeMatchTransfer(level, index) {
  const [stem, evidence, distractor] = matchTransfer[level][index];
  const answerIndex = index % 2;
  const passages = answerIndex === 0 ? [evidence, distractor] : [distractor, evidence];
  const answer = letters[answerIndex];
  return {
    id: `matching-${level}-transfer-${index + 1}`, level, title: '新材料段落定位', paragraphLabels: true,
    passage: passages.map((text, i) => ({ id: `${letters[i]}1`, para: i + 1, text })),
    evidence: [`${answer}1`], correctNote: `“${evidence}” 完整对应题干的主体与动作。另一段的相关词汇无法支撑整条陈述。`,
    question: { stem, options: passages.map((_, i) => ({ key: letters[i], text: `段落 ${letters[i]}` })), answer },
    traps: { [letters[1 - answerIndex]]: { type: 'matching_keyword_only', hint: '比较陈述与两段的动作和条件，核对意思是否完整对应。' } },
  };
}

function makeMatchPresets(level) {
  const item = matching[level];
  const passage = item.passages.flatMap((text, para) => text.split(/(?<=\.) /)
    .map((sentence, i) => ({ id: `${letters[para]}${i + 1}`, para: para + 1, text: sentence })));
  const options = item.passages.map((_, i) => ({ key: letters[i], text: `段落 ${letters[i]}` }));
  const order = [5, 1, 8, 3, 7, 0, 4, 2, 9, 6];
  return order.map((index, i) => {
    const [stem, answer] = item.questions[index];
    const [sentence, left, right, supportingSentence] = matchingDetails[level][index];
    const evidence = [`${answer}${sentence + 1}`];
    if (supportingSentence !== undefined) evidence.push(`${answer}${supportingSentence + 1}`);
    const correctNote = `题干的 “${left}” 对应原文的 “${right}”。结合所在段落核对陈述中的对象、动作与条件。`;
    const [nearMiss, nearNote] = matchingNearMisses[level][index] || [];
    return {
      id: `matching-${level}-${i + 1}`, level, title: item.title, tag: READING_TYPES.matching, number: i + 1, originalIndex: index,
      blurb: stem, paragraphLabels: true, passage, evidence,
      question: { stem: `第 ${i + 1} 题 · ${stem}`, options, answer },
      correctNote, errorType: 'matching_paraphrase', diff: { left: right, right: left },
      traps: Object.fromEntries(options.filter(option => option.key !== answer).map(option => [option.key, {
        type: option.key === nearMiss ? 'matching_keyword_only' : 'matching_paraphrase',
        hint: option.key === nearMiss ? '两段可能都有相似的词。核对对应的是谁、发生在哪个阶段，以及满足什么条件。'
          : '先圈出陈述中的主体与动作，再核对范围或条件。允许同一段支持多条陈述。',
        explanation: option.key === nearMiss ? `${nearNote}${correctNote}` : `所选段落无法完整支持这条陈述。${correctNote}`,
      }])),
      transfer: makeMatchTransfer(level, index),
    };
  });
}

const guidedPresets = Object.fromEntries(['CET4', 'CET6'].map(level => [level, {
  banked: makeWordPresets(level), matching: makeMatchPresets(level),
}]));

export function stationReadingPresets(level, kind) {
  return guidedPresets[level]?.[kind] || [];
}

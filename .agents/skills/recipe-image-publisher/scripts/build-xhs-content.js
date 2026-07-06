#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const STATUS_SCRIPT = path.join(__dirname, 'status-table.js');

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith('--')) {
      args._.push(item);
      continue;
    }
    const key = item.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[key] = true;
    else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if ((result.status ?? 1) !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result.stdout;
}

function selectRecipe(args) {
  const selectArgs = [STATUS_SCRIPT, 'select-publish'];
  if (args.name) selectArgs.push('--name', args.name);
  if (args.dir) selectArgs.push('--dir', args.dir);
  if (args.mode) selectArgs.push('--mode', args.mode);
  if (args.seed) selectArgs.push('--seed', args.seed);
  if (args['status-file']) selectArgs.push('--status-file', args['status-file']);
  return JSON.parse(run('node', selectArgs));
}

function stripMarkdown(text) {
  return text
    .replace(/!\[[^\]]*]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanLine(line) {
  return stripMarkdown(line)
    .replace(/^#{1,6}\s*/, '')
    .replace(/^[-*+]\s*/, '')
    .replace(/^\d+[.、]\s*/, '')
    .trim();
}

function section(markdown, title) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${title}`);
  if (start === -1) return '';
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n').trim();
}

function listItems(text) {
  return text
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((line) => (
      line
      && !line.startsWith('如果您遵循本指南')
      && !['准备', '制作'].includes(line)
    ));
}

function orderedItems(text) {
  return text
    .split(/\r?\n/)
    .filter((line) => /^\s*\d+[.、]\s*/.test(line))
    .map(cleanLine)
    .filter(Boolean);
}

function intro(markdown) {
  const beforeFirstSection = markdown.split(/^##\s+/m)[0] || '';
  return beforeFirstSection
    .split(/\r?\n/)
    .map((line) => stripMarkdown(line))
    .filter((line) => (
      line
      && !line.startsWith('#')
      && !line.startsWith('预估烹饪难度')
      && !line.startsWith('预估卡路里')
    ))[0] || '';
}

function metadata(markdown) {
  return {
    difficulty: markdown.match(/^预估烹饪难度[:：]\s*(.+)$/m)?.[1]?.trim() || '',
    calories: markdown.match(/^预估卡路里[:：]\s*(.+)$/m)?.[1]?.trim() || '',
  };
}

function splitSentences(text) {
  return stripMarkdown(text)
    .split(/(?<=[。！？；])/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function trimSentence(text, maxChars) {
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const punctuation = Math.max(cut.lastIndexOf('，'), cut.lastIndexOf('；'), cut.lastIndexOf('。'));
  return `${cut.slice(0, punctuation > 12 ? punctuation : maxChars).replace(/[，；。]$/, '')}。`;
}

function conciseIntro(markdown, name) {
  const sentences = splitSentences(intro(markdown));
  const useful = sentences.filter((line) => (
    !line.includes('富含')
    && !line.includes('有助于')
    && !line.includes('提供优质蛋白')
    && !line.includes('更易消化')
  ));
  const picked = useful[0] || sentences[0] || '';
  if (!picked) return '';
  return trimSentence(
    picked
      .replace(new RegExp(`^${name}是(?:一|1)道`), '')
      .replace(/^这是(?:一|1)道/, '')
      .replace(/^经典的/, '')
      .replace(/^家常/, '')
      .replace(/属于典型的/, '')
      .replace(/制作非常简单，只需/, '')
      .replace(/烹饪难度中等，新手稍加练习即可掌握，?/, '')
      .replace(/预计制作时长约/, '约')
      .trim()
      .replace(/^[，。；、\s]+/, ''),
    48,
  );
}

function rewriteAmount(line) {
  return line
    .replace(/。.+$/, '')
    .replace(/，色拉油、猪油、花生油都可以/g, '')
    .replace(/，葱白切段备用/g, '')
    .replace(/，中间切开备用/g, '')
    .replace(/如果上一步.+$/, '')
    .trim();
}

function rewriteStep(step) {
  const rewritten = step
    .replace(/水烧开后，在沸腾状态下快速倒入盛有鸡蛋的碗中。?/g, '沸水快速冲入蛋液碗')
    .replace(/冷水放料酒姜片，五花肉放入开火慢慢加入到水沸腾后捞出/g, '五花肉冷水下锅，加料酒、姜片，煮沸后捞出')
    .replace(/请将辅料分为两个"预备包"：?/g, '辅料分成去腥包和炖煮包')
    .replace(/凉水自来水即可/g, '备好凉水')
    .replace(/小葱小葱白色的部分葱白切成小段（小葱最佳，大葱也可以）/g, '葱白切段')
    .replace(/蒜中间切开，不要拍扁，否则难以捞出以至最后收汁时影响味道/g, '蒜瓣切开，不要拍碎')
    .replace(/将焯过水的五花肉捞出，稍微放凉（不烫手即可），切成边长约 3cm × 3cm × 3cm 的正方体块（焯水后肉质收紧，此时切块比生肉时更容易且成品大小更均匀。3cm 切块最终成品约为 2.5cm，是最适宜入口且容易烧透的尺寸）/g, '焯好的五花肉放凉，切成约 3cm 方块')
    .replace(/另起锅炒糖色，注意：在此菜谱中，请采用其中提到的"操作 2"来制作，即在糖液起密集小泡时，迅速将 B包（生姜、葱白、蒜、花椒、八角、香叶）倒入锅中爆香/g, '另锅炒糖色，密集小泡时放入炖煮包爆香')
    .replace(/爆出香味后（约 5-10 秒内），先不要加开水，而是立刻将焯过水的五花肉倒入锅中大火翻炒，让肉块均匀裹上糖色并煸炒出油脂。待闻到肉香后，再倒入开水至没过全部肉，盖上锅盖，转中小火炖煮 50 分钟-60 分钟（高压锅则为 40 分钟）/g, '爆香后放入五花肉，大火翻炒裹糖色，再加开水没过肉，中小火炖 50-60 分钟')
    .replace(/盖上锅盖煮至沸腾后，每隔 25 分钟打开盖子将浮在表面的油和沫捞出/g, '煮沸后每隔 25 分钟撇去表面油沫')
    .replace(/当水的高度减至肉最高的高度与锅底高度的 3\/5 时，转中火，并捞出除肉和水以外的所有辅料，开始收汁/g, '汤汁降到约 3/5 高度时转中火，捞出辅料收汁')
    .replace(/打开锅盖，待汤汁快没有的时粘稠状出锅（切记不可收干）/g, '开盖收到汤汁浓稠即可，别收干')
    .replace(/，备用/g, '')
    .replace(/取炒锅，?/g, '')
    .replace(/起锅水烧开/g, '水烧开')
    .replace(/起锅，?/g, '锅中')
    .replace(/倒入/g, '加入')
    .replace(/下肉块/g, '放入肉块')
    .replace(/取出放入盘中备用/g, '捞出沥干')
    .replace(/取出沥干/g, '捞出沥干')
    .replace(/取出/g, '盛出')
    .replace(/将锅中水倒掉后，将锅加热干燥/g, '锅擦干烧热')
    .replace(/待油温升高后，?/g, '油热后')
    .replace(/将处理好的/g, '放入')
    .replace(/下入/g, '放入')
    .replace(/继续加入/g, '放回')
    .replace(/加入到水沸腾后/g, '煮到沸腾后')
    .replace(/加热水焖煮/g, '再加热水焖煮')
    .replace(/(\d+)\s*S/g, '$1 秒')
    .replace(/反复翻炒/g, '翻炒')
    .replace(/即可出锅/g, '出锅')
    .replace(/秒\s+(后|盛出|出锅)/g, '秒$1')
    .replace(/\s+/g, ' ')
    .trim();
  return rewritten.replace(/[。；，]$/, '');
}

function rewriteNote(note) {
  return trimSentence(note, 58)
    .replace(/^最后一个步骤，可以考虑/, '收尾可')
    .replace(/否则汤可能会浑浊影响口感/g, '否则汤色和口感都会受影响')
    .replace(/此为/g, '这是')
    .replace(/此汤乃/g, '')
    .trim();
}

function compactSteps(steps) {
  const rewritten = steps.map(rewriteStep);
  if (rewritten.length <= 6) return rewritten;
  const prep = rewritten.slice(0, 3).join('；');
  const cook = rewritten.slice(3);
  return [`备菜：${prep}`, ...mergeSteps(cook)];
}

function includeDetail(line) {
  return /分钟|秒|火|沸|焯|收汁|不要|避免|可根据|调整|替代|代替|撇|没过|粘|浑浊|上色|糖色|炖|口味/.test(line);
}

function buildSupplementDetails({ amounts, steps, notes }) {
  const details = [];

  for (const note of notes.map(rewriteNote)) {
    if (details.length >= 2) break;
    details.push(note);
  }

  for (const step of steps) {
    if (details.length >= 3) break;
    if (includeDetail(step) && !step.startsWith('备菜：')) details.push(step);
  }

  for (const amount of amounts) {
    if (details.length >= 3) break;
    if (/可根据|调整|建议|减半|口味|接受度|替代|代替/.test(amount)) {
      details.push(amount);
    }
  }

  return [...new Set(details)]
    .map((item) => trimSentence(item, 64))
    .slice(0, 3);
}

function takeByLength(items, maxItems, maxChars) {
  const selected = [];
  let length = 0;
  for (const item of items) {
    if (selected.length >= maxItems) break;
    const nextLength = length + item.length;
    if (selected.length > 0 && nextLength > maxChars) break;
    selected.push(item);
    length = nextLength;
  }
  return selected;
}

function mergeSteps(steps) {
  if (steps.length <= 7) return steps;
  const head = steps.slice(0, 5);
  const tail = steps.slice(5);
  return head.concat(tail.join('；'));
}

function titleFor(selection) {
  const name = selection.name;
  if (name.length >= 9) return name;
  if (selection.type === '汤羹') return `${name}做法`;
  return `${name}家常做法`;
}

function buildBody(selection, markdown) {
  const meta = metadata(markdown);
  const amounts = takeByLength(
    listItems(section(markdown, '计算')).map((line) => rewriteAmount(line.replace(/注：.+$/, '').trim())).filter((line) => (
      line
      && !line.includes('正好够')
      && !line.includes('每次制作前需要确定')
      && !line.endsWith('份量：')
      && line !== '每份：'
    )),
    8,
    180,
  );
  const operationSection = section(markdown, '操作');
  const rawSteps = orderedItems(operationSection);
  const steps = compactSteps(takeByLength(rawSteps.length > 0 ? rawSteps : listItems(operationSection), 15, 900));
  const notes = takeByLength(listItems(section(markdown, '附加内容')), 3, 140);

  const lines = [`${selection.name}｜${selection.type === '汤羹' ? '家常汤' : '家常做法'}`];
  const summary = conciseIntro(markdown, selection.name);
  if (summary) lines.push(`图外补充：${summary}`);

  const details = buildSupplementDetails({ amounts, steps, notes });
  if (details.length > 0) {
    lines.push('注意：');
    details.forEach((detail, index) => lines.push(`${index + 1}. ${detail}`));
  }

  const metaItems = [];
  if (meta.difficulty) metaItems.push(`难度 ${meta.difficulty}`);
  if (meta.calories) metaItems.push(`约 ${meta.calories}`);
  if (metaItems.length > 0) lines.push(`参考：${metaItems.join('，')}`);

  lines.push(`#${selection.name} #家常菜 #菜谱`);
  return lines.join('\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const selection = selectRecipe(args);
  const markdown = fs.readFileSync(selection.recipe_md, 'utf8');
  const content = {
    name: selection.name,
    type: selection.type,
    dir: selection.dir,
    recipe_md: selection.recipe_md,
    image_path: selection.image_path,
    title: titleFor(selection),
    body: buildBody(selection, markdown),
  };

  if (args.json) console.log(JSON.stringify(content, null, 2));
  else {
    console.log(`TITLE: ${content.title}`);
    console.log('');
    console.log(content.body);
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

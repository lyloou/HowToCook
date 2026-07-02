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
  const ingredients = takeByLength(listItems(section(markdown, '必备原料和工具')), 10, 120);
  const amounts = takeByLength(
    listItems(section(markdown, '计算')).filter((line) => (
      !line.includes('每次制作前需要确定')
      && !line.endsWith('份量：')
      && line !== '每份：'
    )),
    12,
    220,
  );
  const steps = mergeSteps(takeByLength(listItems(section(markdown, '操作')), 12, 360));
  const notes = takeByLength(listItems(section(markdown, '附加内容')), 3, 140);

  const lines = [selection.name];
  const summary = intro(markdown);
  if (summary) lines.push(summary);

  const metaItems = [];
  if (meta.difficulty) metaItems.push(`难度：${meta.difficulty}`);
  if (meta.calories) metaItems.push(`热量：${meta.calories}`);
  if (metaItems.length > 0) lines.push(metaItems.join('，'));

  if (ingredients.length > 0) lines.push(`食材：${ingredients.join('、')}`);
  if (amounts.length > 0) lines.push(`用量：${amounts.join('；')}`);
  if (steps.length > 0) {
    lines.push('做法：');
    steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
  }
  if (notes.length > 0) lines.push(`提示：${notes.join('；')}`);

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

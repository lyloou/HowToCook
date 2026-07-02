#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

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

function runSelect(args) {
  const script = '.agents/skills/recipe-image-publisher/scripts/status-table.js';
  const cmdArgs = [script, 'select-generate'];
  for (const key of ['mode', 'name', 'dir', 'seed', 'status-file']) {
    if (args[key]) cmdArgs.push(`--${key}`, String(args[key]));
  }
  const result = spawnSync('node', cmdArgs, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr.trim() || result.stdout.trim());
  return JSON.parse(result.stdout);
}

function section(text, title) {
  const pattern = new RegExp(`^## ${title}\\s*$([\\s\\S]*?)(?=^## |\\z)`, 'm');
  return text.match(pattern)?.[1]?.trim() || '';
}

function bullets(text, limit = 10) {
  return text.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s+/.test(line))
    .map((line) => line.replace(/^[-*]\s+/, '').trim())
    .filter(Boolean)
    .slice(0, limit);
}

function numbered(text, limit = 6) {
  return text.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^\d+\.\s+/.test(line))
    .map((line) => line.replace(/^\d+\.\s+/, '').trim())
    .filter(Boolean)
    .slice(0, limit);
}

function shortStep(step) {
  return step
    .replace(/[，,。；;].*$/, '')
    .replace(/\（.*?\）/g, '')
    .replace(/\(.*?\)/g, '')
    .slice(0, 15);
}

function representativeSteps(steps) {
  if (steps.length <= 6) return steps;
  const chosen = [];
  function addBy(pattern, reverse = false) {
    const indexes = steps.map((_, index) => index);
    if (reverse) indexes.reverse();
    const index = indexes.find((item) => pattern.test(steps[item]));
    if (index !== undefined && !chosen.includes(index)) chosen.push(index);
  }
  addBy(/切|洗|焯|腌|泡发|处理|备用/);
  addBy(/调.*汁|料汁|蚝油|生抽|白糖|盐|淀粉/);
  addBy(/热锅|加油|煎|爆香|炒香|放入葱|葱白/);
  addBy(/放入.*(主料|鱼|虾|肉|豆腐|海参|蛋|菜)|下锅|倒入.*锅/);
  addBy(/加.*水|热水|炖|焖|煮|蒸|烤|烧/);
  addBy(/收汁|勾芡|水淀粉|盛盘|出锅|装盘|关火/, true);
  for (let index = 0; chosen.length < 6 && index < steps.length; index += 1) {
    if (!chosen.includes(index) && !/空碗|等待/.test(steps[index])) chosen.push(index);
  }
  return chosen
    .sort((a, b) => a - b)
    .slice(0, 6)
    .map((index) => steps[index]);
}

function inferPalette(name, ingredients) {
  const joined = `${name} ${ingredients.join(' ')}`;
  if (/虾|蟹|鱼|蛏|生蚝|鳝|海参/.test(joined)) return '海鲜暖橙、葱姜青绿、米白、酱汁琥珀色';
  if (/豆腐|蛋/.test(joined)) return '蛋黄金、豆腐米白、葱绿、浅酱色';
  if (/牛|羊|猪|鸡|鸭|排骨|肉/.test(joined)) return '酱汁红棕、肉香焦褐、葱姜青绿、米白';
  if (/青菜|菜心|西兰花|黄瓜|芹菜|生菜/.test(joined)) return '蔬菜青绿、蒜香米白、浅金、淡酱色';
  return '食材自然色、米白纸色、温暖浅金、葱姜青绿';
}

function buildPrompt(selection) {
  const text = fs.readFileSync(selection.recipe_md, 'utf8');
  const title = text.match(/^#\s+(.+?)的做法\s*$/m)?.[1] || selection.name;
  const intro = text.split(/\r?\n/).find((line) => line.trim() && !line.startsWith('#') && !line.startsWith('!['))?.trim() || '';
  const difficulty = text.match(/预估烹饪难度：\s*([★]+)/)?.[1] || '';
  const calories = text.match(/预估卡路里：\s*(\d+\s*大卡)/)?.[1] || '';
  const ingredients = bullets(section(text, '计算'), 10);
  const tools = bullets(section(text, '必备原料和工具'), 10);
  const steps = numbered(section(text, '操作'), 20);
  const finalSteps = (steps.length ? representativeSteps(steps) : ['备齐食材', '处理主料', '加入调味', '加热成熟', '装盘完成']).map(shortStep);
  const palette = inferPalette(title, ingredients.concat(tools));
  const time = intro.match(/约需\s*([^，。]+)|大约\s*([^，。]+)|预计\s*([^，。]+)/)?.slice(1).find(Boolean) || '按菜谱时间';
  const subtitle = `${time} 家常菜单式步骤图`;
  const ingredientLine = ingredients.length ? ingredients.join('、') : tools.join('、');
  const prompt = `生成一张竖版 3:4 的“菜单式菜谱步骤图”，适合小红书/公众号/食谱书页使用。整体是一张围绕“${title}”的清晰中文菜谱图，信息清楚，用户看图就能跟着做。\n\n画面布局：\n\n1. 顶部：大标题“${title}”，副标题“${subtitle}”，旁边用小标签展示“难度 ${difficulty || '按菜谱'} / ${time} / ${calories || '热量见菜谱'}”。\n2. 标题下方或顶部右侧：食材工具清单，配小图标，包含“${ingredientLine}”。\n3. 主体：${finalSteps.length} 个连续编号步骤卡片，每个步骤是“编号 + 小插图 + 10-15 字中文说明”：\n${finalSteps.map((item, index) => `   - ${index + 1} ${item}`).join('\n')}\n4. 底部：成品图区域，画出一份完成的“${title}”，突出主要食材、自然光泽和家常热气。\n5. 在标题区、成品区或右下角加入一个小号红色中式印章，印章文字为“小样”；印章必须小且融入设计，不要遮挡标题、食材清单或步骤文字。\n\n视觉风格：手绘水彩 + 精致中式菜单排版 + 轻微米色纸纹背景。色彩以${palette}为主。图中中文必须清晰、端正、少字、不拥挤。每个步骤插图必须和说明一致，步骤编号连续明显。食材列表与步骤呼应，成品图诱人但不压过步骤。步骤画面必须连续：后一步延续前一步的食材状态、切法、熟度和份量；成品必须像这些步骤累积后的结果，不能退回生食材状态。\n\n避免：不要画错主食材。不要加入菜谱中没有的核心食材。不要出现荧光色或不自然蓝紫色食物。不要让步骤文字超过 15 字。不要漏掉关键烹饪动作。不要加入英文或无关品牌元素。不要使用大面积半透明水印。`;
  const md = `# ${title}菜单式菜谱图 Prompt\n\n## 菜谱事实\n\n- 菜名：${title}\n- 类型：${selection.type}\n- 时间：${time}\n- 难度：${difficulty || '未提取'}\n- 热量：${calories || '未提取'}\n- 主要食材和工具：${ingredientLine}\n- 核心流程：${steps.join('；')}\n\n## 最终出图 Prompt\n\n${prompt}\n`;
  return { prompt, markdown: md };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const selection = runSelect(args);
  const { prompt, markdown } = buildPrompt(selection);
  fs.writeFileSync(selection.prompt_path, markdown);
  console.log(JSON.stringify({ ...selection, final_prompt: prompt }, null, 2));
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

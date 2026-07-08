#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const DEFAULT_STATUS_FILE = 'recipe-image-publish-status.md';
const HEADERS = [
  '菜谱类型',
  '名称',
  '目录路径',
  '生成状态',
  '生成状态描述',
  '生成图路径',
  '生成时间',
  '发布状态',
  '发布状态描述',
  '发布返回信息',
  '发布时间',
];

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

function splitRow(line) {
  let text = line.trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|')) text = text.slice(0, -1);
  const cells = [];
  let current = '';
  let escaped = false;
  for (const char of text) {
    if (escaped) {
      current += char;
      escaped = false;
    } else if (char === '\\') {
      escaped = true;
    } else if (char === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function escapeCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function makeRow(cells) {
  return `| ${cells.map(escapeCell).join(' | ')} |`;
}

function readTable(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const headerIndex = lines.findIndex((line) => {
    if (!line.startsWith('|')) return false;
    return splitRow(line).join('\t') === HEADERS.join('\t');
  });
  if (headerIndex === -1) throw new Error(`Cannot find expected status table header in ${file}`);

  const rows = [];
  for (let i = headerIndex + 2; i < lines.length; i += 1) {
    if (!lines[i].startsWith('|')) continue;
    const cells = splitRow(lines[i]);
    if (cells.length === HEADERS.length) rows.push({ lineIndex: i, cells });
  }
  return { lines, rows };
}

function cell(row, header) {
  return row.cells[HEADERS.indexOf(header)];
}

function setCell(row, header, value) {
  row.cells[HEADERS.indexOf(header)] = value || '';
}

function normalizePublishInfo(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text.replace(/\r?\n+/g, ' ');
  }
}

function findRecipeMarkdown(row) {
  const name = cell(row, '名称');
  const dir = cell(row, '目录路径');
  const exact = path.join(dir, `${name}.md`);
  if (fs.existsSync(exact)) return exact;

  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`Recipe directory does not exist: ${dir}`);
  }

  const candidates = fs.readdirSync(dir)
    .filter((entry) => entry.endsWith('.md') && !entry.endsWith('_prompt.md'))
    .map((entry) => path.join(dir, entry));

  for (const file of candidates) {
    const title = fs.readFileSync(file, 'utf8').match(/^#\s+(.+?)\s*$/m)?.[1]?.replace(/的做法$/, '');
    if (title === name) return file;
  }
  if (candidates.length === 1) return candidates[0];
  throw new Error(`Cannot identify recipe Markdown for ${name} under ${dir}`);
}

function buildSelection(row) {
  const dir = cell(row, '目录路径');
  const recipeMd = findRecipeMarkdown(row);
  const assetDir = path.dirname(recipeMd);
  const dirName = path.basename(assetDir);
  return {
    row_line: row.lineIndex + 1,
    type: cell(row, '菜谱类型'),
    name: cell(row, '名称'),
    dir,
    generation_status: cell(row, '生成状态'),
    generation_description: cell(row, '生成状态描述'),
    image_path: cell(row, '生成图路径') || path.join(assetDir, `${dirName}_recipe.png`).split(path.sep).join('/'),
    generated_at: cell(row, '生成时间'),
    publish_status: cell(row, '发布状态'),
    publish_description: cell(row, '发布状态描述'),
    publish_info: cell(row, '发布返回信息'),
    published_at: cell(row, '发布时间'),
    recipe_md: recipeMd.split(path.sep).join('/'),
    asset_dir: assetDir.split(path.sep).join('/'),
    prompt_path: path.join(assetDir, `${dirName}_prompt.md`).split(path.sep).join('/'),
  };
}

function matchSpecified(rows, args) {
  let matches = rows;
  if (args.name) matches = matches.filter((row) => cell(row, '名称') === args.name);
  if (args.dir) matches = matches.filter((row) => cell(row, '目录路径') === args.dir);
  if (!args.name && !args.dir) return null;
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one specified row, got ${matches.length}`);
  }
  return matches[0];
}

function pick(candidates, args, defaultMode) {
  if (candidates.length === 0) throw new Error('No matching rows');
  const mode = args.mode || defaultMode;
  if (mode === 'sequential') return candidates[0];
  if (mode !== 'random') throw new Error(`Invalid --mode: ${mode}`);
  const index = args.seed === undefined
    ? Math.floor(Math.random() * candidates.length)
    : Math.abs(Number(args.seed)) % candidates.length;
  return candidates[index];
}

function commandSelectGenerate(args) {
  const table = readTable(args['status-file'] || DEFAULT_STATUS_FILE);
  const specified = matchSpecified(table.rows, args);
  const row = specified || pick(
    table.rows.filter((item) => cell(item, '生成状态') === '空'),
    args,
    'sequential',
  );
  console.log(JSON.stringify(buildSelection(row), null, 2));
}

function commandSelectPublish(args) {
  const table = readTable(args['status-file'] || DEFAULT_STATUS_FILE);
  const specified = matchSpecified(table.rows, args);
  const row = specified || pick(
    table.rows.filter((item) => (
      cell(item, '生成状态') === '生成成功'
      && cell(item, '发布状态') !== '发布成功'
      && cell(item, '生成图路径')
      && (!args.type || cell(item, '菜谱类型') === args.type)
    )),
    args,
    'random',
  );
  console.log(JSON.stringify(buildSelection(row), null, 2));
}

function findUpdateRow(table, args) {
  for (const key of ['dir', 'name']) {
    if (!args[key]) throw new Error(`Missing --${key}`);
  }
  const matches = table.rows.filter((row) => cell(row, '名称') === args.name && cell(row, '目录路径') === args.dir);
  if (matches.length !== 1) throw new Error(`Expected exactly one row for ${args.name} at ${args.dir}, got ${matches.length}`);
  return matches[0];
}

function writeTable(file, table) {
  for (const row of table.rows) table.lines[row.lineIndex] = makeRow(row.cells);
  fs.writeFileSync(file, table.lines.join('\n'));
}

function commandUpdateGenerate(args) {
  const allowed = new Set(['空', '生成成功', '生成失败']);
  if (!allowed.has(args.status)) throw new Error(`Invalid generation status: ${args.status}`);
  const file = args['status-file'] || DEFAULT_STATUS_FILE;
  const table = readTable(file);
  const row = findUpdateRow(table, args);
  setCell(row, '生成状态', args.status);
  setCell(row, '生成状态描述', args.description);
  setCell(row, '生成图路径', args.image);
  setCell(row, '生成时间', args['generated-at']);
  writeTable(file, table);
}

function commandUpdatePublish(args) {
  const allowed = new Set(['空', '发布成功', '发布失败']);
  if (!allowed.has(args.status)) throw new Error(`Invalid publish status: ${args.status}`);
  const file = args['status-file'] || DEFAULT_STATUS_FILE;
  const table = readTable(file);
  const row = findUpdateRow(table, args);
  setCell(row, '发布状态', args.status);
  setCell(row, '发布状态描述', args.description);
  setCell(row, '发布返回信息', normalizePublishInfo(args['publish-info']));
  setCell(row, '发布时间', args['published-at']);
  writeTable(file, table);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];
  if (command === 'select-generate') return commandSelectGenerate(args);
  if (command === 'select-publish') return commandSelectPublish(args);
  if (command === 'update-generate') return commandUpdateGenerate(args);
  if (command === 'update-publish') return commandUpdatePublish(args);
  throw new Error('Usage: status-table.js <select-generate|select-publish|update-generate|update-publish> [options]');
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

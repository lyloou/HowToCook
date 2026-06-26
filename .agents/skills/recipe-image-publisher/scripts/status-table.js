#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const DEFAULT_STATUS_FILE = 'recipe-image-publish-status.md';
const HEADERS = ['菜谱类型', '名称', '目录路径', '状态', '状态描述', '生成图路径', '发布返回信息', '发布时间'];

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
    if (next === undefined || next.startsWith('--')) {
      args[key] = true;
    } else {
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
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);
  const headerIndex = lines.findIndex((line) => {
    if (!line.startsWith('|')) return false;
    return splitRow(line).join('\t') === HEADERS.join('\t');
  });
  if (headerIndex === -1) {
    throw new Error(`Cannot find expected status table header in ${file}`);
  }
  const rows = [];
  for (let i = headerIndex + 2; i < lines.length; i += 1) {
    if (!lines[i].startsWith('|')) continue;
    const cells = splitRow(lines[i]);
    if (cells.length !== HEADERS.length) continue;
    rows.push({ lineIndex: i, cells });
  }
  return { text, lines, headerIndex, rows };
}

function findRecipeMarkdown(row) {
  const name = row.cells[1];
  const dir = row.cells[2];
  const exact = path.join(dir, `${name}.md`);
  if (fs.existsSync(exact)) return exact;

  const dirBase = path.basename(dir);
  const byDirName = path.join(dir, `${dirBase}.md`);
  if (fs.existsSync(byDirName)) return byDirName;

  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    throw new Error(`Recipe directory does not exist: ${dir}`);
  }

  const candidates = fs.readdirSync(dir)
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => path.join(dir, entry));

  for (const file of candidates) {
    const text = fs.readFileSync(file, 'utf8');
    const title = text.match(/^#\s+(.+?)\s*$/m)?.[1]?.replace(/的做法$/, '');
    if (title === name) return file;
  }

  if (candidates.length === 1) return candidates[0];
  throw new Error(`Cannot identify recipe Markdown for ${name} under ${dir}`);
}

function buildSelection(row) {
  const name = row.cells[1];
  const dir = row.cells[2];
  const recipeMd = findRecipeMarkdown(row);
  const recipeDir = path.dirname(recipeMd);
  const assetDir = path.basename(recipeDir) === name
    ? recipeDir
    : path.join(dir, name);
  const dirName = path.basename(assetDir);
  return {
    row_line: row.lineIndex + 1,
    type: row.cells[0],
    name,
    dir,
    status: row.cells[3],
    recipe_md: recipeMd.split(path.sep).join('/'),
    asset_dir: assetDir.split(path.sep).join('/'),
    prompt_path: path.join(assetDir, `${dirName}_prompt.md`).split(path.sep).join('/'),
    image_path: path.join(assetDir, `${dirName}_recipe.jpg`).split(path.sep).join('/'),
  };
}

function commandSelect(args) {
  const file = args['status-file'] || DEFAULT_STATUS_FILE;
  const table = readTable(file);
  const candidates = table.rows.filter((row) => row.cells[3] === '空');
  if (candidates.length === 0) {
    throw new Error('No rows with status 空');
  }
  const index = args.seed === undefined
    ? Math.floor(Math.random() * candidates.length)
    : Number(args.seed) % candidates.length;
  console.log(JSON.stringify(buildSelection(candidates[index]), null, 2));
}

function commandUpdate(args) {
  const required = ['dir', 'name', 'status'];
  for (const key of required) {
    if (!args[key]) throw new Error(`Missing --${key}`);
  }
  const allowed = new Set(['空', '生成失败', '发布失败', '发布成功']);
  if (!allowed.has(args.status)) {
    throw new Error(`Invalid status: ${args.status}`);
  }

  const file = args['status-file'] || DEFAULT_STATUS_FILE;
  const table = readTable(file);
  const matches = table.rows.filter((row) => row.cells[1] === args.name && row.cells[2] === args.dir);
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one row for ${args.name} at ${args.dir}, got ${matches.length}`);
  }

  const row = matches[0];
  row.cells[3] = args.status;
  row.cells[4] = args.description || '';
  row.cells[5] = args.image || '';
  row.cells[6] = args['publish-info'] || '';
  row.cells[7] = args['published-at'] || '';
  table.lines[row.lineIndex] = makeRow(row.cells);
  fs.writeFileSync(file, table.lines.join('\n'));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];
  if (command === 'select') return commandSelect(args);
  if (command === 'update') return commandUpdate(args);
  throw new Error('Usage: status-table.js <select|update> [options]');
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

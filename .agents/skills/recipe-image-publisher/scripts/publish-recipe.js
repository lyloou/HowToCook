#!/usr/bin/env node

const fs = require('fs');
const { spawnSync } = require('child_process');
const path = require('path');

const STATUS_SCRIPT = path.join(__dirname, 'status-table.js');
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);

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

function requireArg(args, key) {
  if (!args[key]) throw new Error(`Missing --${key}`);
  return args[key];
}

function shanghaiTimestamp() {
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return `${formatter.format(new Date()).replace(' ', ' ')} +0800`;
}

function readBody(args) {
  if (args['body-file']) return fs.readFileSync(args['body-file'], 'utf8');
  if (args.body) return args.body;
  const stdin = fs.readFileSync(0, 'utf8');
  if (stdin.trim()) return stdin;
  throw new Error('Missing body content: use --body, --body-file, or stdin');
}

function validateBody(body) {
  if (!/^食材思路：$/m.test(body) || !/^做法要点：$/m.test(body)) {
    throw new Error('Body must contain 食材思路 and 做法要点 sections');
  }
  if (/^(图外补充|注意|参考)：/m.test(body)) {
    throw new Error('Body uses the retired Xiaohongshu content structure');
  }
  if (!/^[-*] .+$/m.test(body) || !/^1[.、] .+$/m.test(body)) {
    throw new Error('Body must contain ingredient bullets and numbered cooking highlights');
  }
  const ingredientCount = body.match(/^[-*] .+$/gm)?.length || 0;
  const stepCount = body.match(/^\d+[.、] .+$/gm)?.length || 0;
  if (ingredientCount < 3 || ingredientCount > 6 || stepCount < 3 || stepCount > 5) {
    throw new Error('Body must contain 3-6 ingredient ideas and 3-5 cooking highlights');
  }
}

function validateImage(imagePath) {
  if (!fs.existsSync(imagePath)) throw new Error(`Image does not exist: ${imagePath}`);
  const stat = fs.statSync(imagePath);
  if (!stat.isFile()) throw new Error(`Image is not a file: ${imagePath}`);
  const ext = path.extname(imagePath).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(ext)) throw new Error(`Image must be PNG or JPEG: ${imagePath}`);
}

function extractJson(text) {
  const start = text.indexOf('{');
  if (start === -1) return '';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (escaped) {
      escaped = false;
    } else if (char === '\\') {
      escaped = true;
    } else if (char === '"') {
      inString = !inString;
    } else if (!inString && char === '{') {
      depth += 1;
    } else if (!inString && char === '}') {
      depth -= 1;
      if (depth === 0) {
        const candidate = text.slice(start, i + 1);
        try {
          return JSON.stringify(JSON.parse(candidate));
        } catch {
          break;
        }
      }
    }
  }
  const candidate = text.slice(start).trim();
  try {
    return JSON.stringify(JSON.parse(candidate));
  } catch {
    return candidate.replace(/\s+/g, ' ').trim();
  }
}

function run(cmd, cmdArgs, options = {}) {
  const result = spawnSync(cmd, cmdArgs, {
    encoding: 'utf8',
    ...options,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    combined: `${result.stdout || ''}${result.stderr || ''}`,
    error: result.error,
  };
}

function runStatusUpdate({ dir, name, status, description, publishInfo, publishedAt, statusFile }) {
  const args = [
    STATUS_SCRIPT,
    'update-publish',
    '--dir', dir,
    '--name', name,
    '--status', status,
    '--description', description,
    '--publish-info', publishInfo,
    '--published-at', publishedAt,
  ];
  if (statusFile) args.push('--status-file', statusFile);
  const result = run('node', args);
  if (result.status !== 0) {
    throw new Error(`Failed to update publish status: ${result.combined.trim()}`);
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const dir = requireArg(args, 'dir');
  const name = requireArg(args, 'name');
  const title = requireArg(args, 'title');
  const imagePath = requireArg(args, 'image');
  const statusFile = args['status-file'];
  const body = readBody(args);

  validateBody(body);
  validateImage(imagePath);

  const auth = run('sh', ['-lc', 'xhs status --yaml >/dev/null && echo AUTH_OK || echo AUTH_NEEDED']);
  if (!auth.combined.includes('AUTH_OK')) {
    throw new Error('Xiaohongshu authentication required');
  }

  const post = run('xhs', ['post', '--title', title, '--body', body, '--images', imagePath, '--json']);
  const publishedAt = shanghaiTimestamp();
  const publishInfo = extractJson(post.combined) || post.combined.trim();

  if (post.status === 0) {
    runStatusUpdate({
      dir,
      name,
      status: '发布成功',
      description: '已发布到小红书',
      publishInfo,
      publishedAt,
      statusFile,
    });
  } else {
    runStatusUpdate({
      dir,
      name,
      status: '发布失败',
      description: 'xhs post 失败',
      publishInfo,
      publishedAt,
      statusFile,
    });
    process.stderr.write(post.combined);
    process.exit(post.status);
  }

  process.stdout.write(`${publishInfo}\n`);
}

try {
  main();
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(1);
}

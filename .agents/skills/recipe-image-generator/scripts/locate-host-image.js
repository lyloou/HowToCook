#!/usr/bin/env node

const fs = require('fs');
const os = require('os');
const path = require('path');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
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

function listDirs(root) {
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const fullPath = path.join(root, entry.name);
      const stat = fs.statSync(fullPath);
      return { path: fullPath, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function listImages(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(png|jpg|jpeg)$/i.test(entry.name))
    .map((entry) => {
      const fullPath = path.join(dir, entry.name);
      const stat = fs.statSync(fullPath);
      return { path: fullPath, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function ensureParentDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root
    ? path.resolve(args.root)
    : path.join(os.homedir(), '.codex', 'generated_images');
  const limit = Number(args.limit || 5);

  if (!fs.existsSync(root)) {
    throw new Error(`host image cache not found: ${root}`);
  }

  const sessionDirs = listDirs(root).slice(0, limit);
  for (const sessionDir of sessionDirs) {
    const images = listImages(sessionDir.path);
    if (images.length > 0) {
      const latest = images[0];
      const result = {
        root,
        session_dir: sessionDir.path,
        image_path: latest.path,
        scanned_sessions: sessionDirs.length,
      };
      if (args['copy-to']) {
        const destination = path.resolve(args['copy-to']);
        ensureParentDir(destination);
        fs.copyFileSync(latest.path, destination);
        result.copied_to = destination;
      }
      console.log(JSON.stringify(result, null, 2));
      return;
    }
  }

  throw new Error(`no host-generated image found in latest ${sessionDirs.length} session directories under ${root}`);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

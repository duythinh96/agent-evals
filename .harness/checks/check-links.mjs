// Kiểm tệp đích, heading Markdown và neo dòng của link tương đối.
// node .harness/checks/check-links.mjs <thư mục hoặc tệp ...>
import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve } from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.data']);
const FENCE = /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[^\S\n]*$/gm;
const anchorCache = new Map();

async function collect(target, out) {
  const info = await stat(target);
  if (info.isFile()) {
    if (extname(target) === '.md') out.push(target);
    return;
  }
  for (const entry of await readdir(target, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    await collect(join(target, entry.name), out);
  }
}

// Thay code và comment bằng khoảng trắng để giữ số dòng báo lỗi.
function blankCode(text) {
  return text
    .replace(FENCE, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/`[^`\n]*`/g, (span) => ' '.repeat(span.length))
    .replace(/<!--[\s\S]*?(?:-->|$)/g, (block) => block.replace(/[^\n]/g, ' '));
}

function slugify(heading) {
  return heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

async function hasLineAnchor(file, start, end = start) {
  const source = await readFile(file, 'utf8');
  const last = source.split('\n').length - Number(source.endsWith('\n') || !source);
  return Number(start) <= Number(end) && Number(end) <= last;
}

async function anchorsOf(file) {
  if (!anchorCache.has(file)) {
    const text = (await readFile(file, 'utf8')).replace(FENCE, '');
    const seen = new Map();
    const anchors = new Set();
    for (const match of text.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
      const base = slugify(match[1]);
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      anchors.add(count ? `${base}-${count}` : base);
    }
    anchorCache.set(file, anchors);
  }
  return anchorCache.get(file);
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

const targets = process.argv.slice(2);
if (!targets.length) {
  console.error('Cần ít nhất một thư mục hoặc tệp.');
  process.exit(2);
}

const files = [];
for (const target of targets) await collect(resolve(target), files);

const problems = [];
for (const file of files) {
  const text = blankCode(await readFile(file, 'utf8'));
  for (const match of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const raw = match[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) continue;
    const [pathPart, anchor] = raw.split('#');
    const target = pathPart ? resolve(dirname(file), decodeURI(pathPart)) : file;
    const line = text.slice(0, match.index).split('\n').length;
    const where = `${relative(process.cwd(), file)}:${line}`;
    if (!(await exists(target))) {
      problems.push(`${where} → ${raw}: không có tệp`);
      continue;
    }
    if (!anchor) continue;
    const decodedAnchor = decodeURIComponent(anchor);
    const lineAnchor = /^L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(decodedAnchor);
    if (lineAnchor) {
      const [, start, end] = lineAnchor;
      if (!(await stat(target)).isFile() || !(await hasLineAnchor(target, start, end))) {
        problems.push(`${where} → ${raw}: không có dòng`);
      }
    } else if (extname(target) === '.md' && !(await anchorsOf(target)).has(decodedAnchor)) {
      problems.push(`${where} → ${raw}: không có anchor`);
    }
  }
}

for (const problem of problems) console.log(problem);
console.log(`Đã kiểm ${files.length} tệp, ${problems.length} link hỏng.`);
process.exit(problems.length ? 1 : 0);

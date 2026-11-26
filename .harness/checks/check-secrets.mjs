// Quét secret trong tệp Git theo dõi và tệp chưa bị ignore; --history quét thêm lịch sử commit.
// Luôn che giá trị khi in. node .harness/checks/check-secrets.mjs [--history]
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';

const PATTERNS = [
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g, ere: 'sk-ant-[A-Za-z0-9_-]{20,}' },
  { name: 'OpenAI API key', re: /\bsk-(proj-)?[A-Za-z0-9]{20,}/g, ere: 'sk-(proj-)?[A-Za-z0-9]{20,}' },
  { name: 'Google API key', re: /AIza[0-9A-Za-z_-]{20,}/g, ere: 'AIza[0-9A-Za-z_-]{20,}' },
  { name: 'GitHub token', re: /\b(ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}/g, ere: '(ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}' },
  { name: 'Private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, ere: '-----BEGIN [A-Z ]*PRIVATE KEY-----' },
];
const ENV_FILE = /(^|\/)\.env(\.[\w-]+)?$/;
// Dùng [ \t]* thay \s* để biến rỗng không bắt nhầm giá trị của dòng kế tiếp.
const ENV_ASSIGN = /^[ \t]*#?[ \t]*([A-Z0-9_]*(TOKEN|SECRET|PASSWORD|API_KEY)[A-Z0-9_]*)[ \t]*=[ \t]*["']?([^"'\s#]+)/gm;
const PLACEHOLDER = /^(your-|<|x{3,}|changeme|example)/i;

const git = (args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const mask = (value) => `${value.slice(0, 4)}…(${value.length} ký tự)`;

let found = 0;
const files = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean);
for (const file of files) {
  if (file.includes('node_modules/')) continue;
  const info = await stat(file).catch(() => null);
  if (!info?.isFile() || info.size > 1024 * 1024) continue;
  const text = await readFile(file, 'utf8');
  if (text.includes('\0')) continue;
  const report = (index, kind, value) => {
    const line = text.slice(0, index).split('\n').length;
    console.log(`${file}:${line} [${kind}] ${mask(value)}`);
    found += 1;
  };
  for (const pattern of PATTERNS) {
    for (const match of text.matchAll(pattern.re)) report(match.index, pattern.name, match[0]);
  }
  if (ENV_FILE.test(file)) {
    for (const match of text.matchAll(ENV_ASSIGN)) {
      if (!PLACEHOLDER.test(match[3])) report(match.index, `biến ${match[1]} có giá trị`, match[3]);
    }
  }
}

if (process.argv.includes('--history')) {
  for (const pattern of PATTERNS) {
    // Ghép -G với mẫu để git không đọc mẫu bắt đầu bằng "-" thành tuỳ chọn.
    const commits = git(['log', '--all', '--format=%h %ad %s', '--date=short', `-G${pattern.ere}`]).trim();
    if (commits) {
      console.log(`\n[lịch sử] ${pattern.name}:\n${commits}`);
      found += 1;
    }
  }
}

console.log(`\nTổng ${found} ứng viên.`);
process.exit(found ? 1 : 0);

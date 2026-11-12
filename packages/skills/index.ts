import {
  readdir,
  readFile,
  lstat,
  mkdir,
  writeFile,
  realpath,
  chmod,
} from "node:fs/promises";
import { resolve, relative, join, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { parse } from "yaml";
import { hash } from "../core/index.js";
import type { Skill } from "../contracts/index.js";
export async function stageSkill(source: string, destination: string) {
  await mkdir(destination, { recursive: true });
  async function walk(dir: string, rel = "") {
    for (const f of await readdir(dir, { withFileTypes: true })) {
      if (f.name === "evals" || f.name === "evals.json") continue;
      const path = join(rel, f.name);
      const from = join(source, path),
        to = join(destination, path);
      if (f.isSymbolicLink()) throw Error("Unsafe snapshot link");
      if (f.isDirectory()) {
        await mkdir(to, { recursive: true, mode: 0o755 });
        await walk(from, path);
      } else if (f.isFile()) {
        await writeFile(to, await readFile(from), {
          mode: path.startsWith("scripts/") ? 0o555 : 0o444,
        });
      }
    }
  }
  await walk(source);
}
export async function importSkill(
  source: string,
  dataDir: string,
  allowedRoot: string,
): Promise<Skill> {
  const root = await realpath(resolve(source));
  const rel = relative(await realpath(resolve(allowedRoot)), root);
  if (rel.startsWith("..") || isAbsolute(rel))
    throw Error("Thư mục nằm ngoài SKILL_IMPORT_ROOT");
  const rootStat = await lstat(root);
  if (rootStat.isSymbolicLink()) throw Error("symlink không được hỗ trợ");
  const files: { path: string; bytes: Buffer }[] = [];
  let total = 0;
  async function walk(dir: string, depth = 0) {
    if (depth > 16) throw Error("Thư mục quá sâu");
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (
        [".git", "node_modules", ".env", ".data"].includes(e.name) ||
        e.name.startsWith(".env.")
      )
        continue;
      const p = join(dir, e.name),
        s = await lstat(p);
      if (s.isSymbolicLink() || (s.nlink > 1 && !s.isDirectory()))
        throw Error("symlink/hardlink không được hỗ trợ");
      if (s.isDirectory()) await walk(p, depth + 1);
      else if (s.isFile()) {
        total += s.size;
        if (
          s.size > 5 * 1024 * 1024 ||
          total > 50 * 1024 * 1024 ||
          files.length >= 5000
        )
          throw Error("Skill vượt giới hạn import");
        files.push({ path: relative(root, p), bytes: await readFile(p) });
      }
    }
  }
  await walk(root);
  const entry = files.find((f) => f.path === "SKILL.md");
  if (!entry) throw Error("Thiếu SKILL.md");
  return saveSkill(entry.bytes.toString(), files, dataDir);
}
export async function createSkill(
  content: string,
  dataDir: string,
): Promise<Skill> {
  if (Buffer.byteLength(content) > 5 * 1024 * 1024)
    throw Error("Skill quá lớn");
  return saveSkill(
    content,
    [{ path: "SKILL.md", bytes: Buffer.from(content) }],
    dataDir,
  );
}
async function saveSkill(
  content: string,
  files: { path: string; bytes: Buffer }[],
  dataDir: string,
): Promise<Skill> {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) throw Error("SKILL.md cần YAML frontmatter");
  const meta = parse(match[1]);
  if (
    !meta ||
    typeof meta.name !== "string" ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(meta.name) ||
    meta.name.length > 64
  )
    throw Error("Tên skill không hợp lệ");
  if (
    typeof meta.description !== "string" ||
    !meta.description.trim() ||
    meta.description.length > 1024
  )
    throw Error("Description phải dài 1–1024 ký tự");
  const manifest = files
    .map((f) => ({
      path: f.path,
      size: f.bytes.length,
      hash: hash(f.bytes.toString("base64")),
    }))
    .sort((a, b) => a.path.localeCompare(b.path));
  const id = randomUUID();
  await mkdir(join(dataDir, "skills", id), { recursive: true });
  for (const f of files) {
    const out = join(dataDir, "skills", id, f.path);
    await mkdir(resolve(out, ".."), { recursive: true });
    await writeFile(out, f.bytes, { mode: 0o600 });
  }
  const findings: Skill["findings"] = [];
  if (content.split("\n").length > 500)
    findings.push({
      severity: "warning",
      message: "SKILL.md vượt 500 dòng; cân nhắc tách references",
    });
  if (meta["allowed-tools"])
    findings.push({
      severity: "info",
      message: "allowed-tools có semantics khác nhau giữa các host",
    });
  if (meta["disable-model-invocation"])
    findings.push({
      severity: "warning",
      message: "Skill explicit-only: kiểm tra lại nhãn auto activation",
    });
  for (const m of content.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
    const target = m[1];
    if (!/^[a-z]+:/i.test(target) && !manifest.some((f) => f.path === target))
      findings.push({
        severity: "warning",
        message: `Không tìm thấy tham chiếu: ${target}`,
      });
  }
  return {
    id,
    name: meta.name,
    description: meta.description,
    content,
    hash: hash(manifest),
    files: manifest,
    findings,
    createdAt: new Date().toISOString(),
  };
}

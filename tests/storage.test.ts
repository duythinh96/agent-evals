import { it, expect } from "vitest";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../packages/storage/index.js";
import { importSkill, stageSkill } from "../packages/skills/index.js";
import { statSync, existsSync } from "node:fs";
it("stages resources readable to the container user and excludes evaluation controls", async () => {
  const root = mkdtempSync(join(tmpdir(), "stage-skill-"));
  try {
    const source = join(root, "source");
    mkdirSync(source);
    mkdirSync(join(source, "evals"));
    mkdirSync(join(source, "scripts"));
    writeFileSync(join(source, "SKILL.md"), "test", { mode: 0o600 });
    writeFileSync(join(source, "scripts", "run.sh"), "echo yes", {
      mode: 0o600,
    });
    writeFileSync(join(source, "evals", "answer.json"), "secret");
    const dest = join(root, "staged");
    await stageSkill(source, dest);
    expect(statSync(join(dest, "SKILL.md")).mode & 0o004).toBe(4);
    expect(statSync(join(dest, "scripts", "run.sh")).mode & 0o001).toBe(1);
    expect(existsSync(join(dest, "evals"))).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
it("rejects an import that escapes through a symlink ancestor", async () => {
  const root = mkdtempSync(join(tmpdir(), "ancestor-import-"));
  try {
    const outside = join(root, "outside");
    mkdirSync(outside);
    mkdirSync(join(outside, "skill"));
    writeFileSync(
      join(outside, "skill", "SKILL.md"),
      "---\nname: test\ndescription: test\n---\nTest",
    );
    const allowed = join(root, "allowed");
    mkdirSync(allowed);
    symlinkSync(outside, join(allowed, "alias"));
    await expect(
      importSkill(join(allowed, "alias", "skill"), join(root, "data"), allowed),
    ).rejects.toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
it("snapshots resources, rejects symlinks and source mutations", async () => {
  const root = mkdtempSync(join(tmpdir(), "skill-test-"));
  try {
    const src = join(root, "source");
    mkdirSync(src);
    writeFileSync(
      join(src, "SKILL.md"),
      "---\nname: test-skill\ndescription: Testing\n---\nRead references.",
    );
    writeFileSync(join(src, "ref.txt"), "original");
    const s = await importSkill(src, join(root, "data"), root);
    writeFileSync(join(src, "ref.txt"), "changed");
    expect(
      readFileSync(join(root, "data", "skills", s.id, "ref.txt"), "utf8"),
    ).toBe("original");
    symlinkSync("/etc/hosts", join(src, "secret"));
    await expect(importSkill(src, join(root, "data"), root)).rejects.toThrow(
      /symlink/i,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
it("persists records and marks interrupted runs without replay", () => {
  const root = mkdtempSync(join(tmpdir(), "store-test-"));
  try {
    let db = new Store(root);
    db.put("runs", "run", { id: "run", status: "running", results: [] });
    db.close();
    db = new Store(root);
    expect(db.get<any>("runs", "run").status).toBe("interrupted");
    db.put("profiles", "a", { id: "a", name: "One", provider: "openai" });
    expect(JSON.stringify(db.list("profiles"))).not.toContain("secret");
    db.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

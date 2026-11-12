import { command, IMAGE } from "../runner/index.js";
import type { Case, Score } from "../contracts/index.js";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
export async function gradeCommand(
  spec: NonNullable<Case["commandGrader"]>,
  outputDir: string,
  signal: AbortSignal,
): Promise<Score> {
  const name = `ev-grader-${randomUUID()}`;
  try {
    const result = await command(
      "docker",
      [
        "run",
        "--name",
        name,
        "--network",
        "none",
        "--read-only",
        "--cap-drop",
        "ALL",
        "--security-opt",
        "no-new-privileges",
        "--pids-limit",
        "32",
        "--memory",
        "256m",
        "--cpus",
        "1",
        "--tmpfs",
        "/tmp:rw,nosuid,size=32m",
        "--mount",
        `type=bind,src=${resolve(outputDir)},dst=/artifacts,readonly`,
        "--workdir",
        "/artifacts",
        IMAGE,
        ...spec.command,
      ],
      spec.timeoutSeconds * 1000,
      signal,
    );
    return {
      criterion: "command",
      verdict:
        result.code === 0 ? "pass" : result.code === 1 ? "fail" : "unscored",
      reason: `Grader exit ${result.code}: ${result.stdout.slice(-1000)} ${result.stderr.slice(-1000)}`,
      evidence: ["output"],
    };
  } catch (e) {
    return {
      criterion: "command",
      verdict: "unscored",
      reason: String(e).slice(0, 1000),
    };
  } finally {
    await command("docker", ["rm", "-f", name], 5000).catch(() => {});
  }
}

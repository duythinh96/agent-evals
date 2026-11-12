import type { Score } from "../contracts/index.js";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
export async function gradeAssertion(
  output: string,
  assertion: { type: "contains" | "equals" | "regex"; value: string },
): Promise<Score> {
  try {
    const result = await new Promise<any>((done, reject) => {
      const child = spawn(
        process.execPath,
        ["--import", "tsx", resolve("packages/graders/assertion-worker.ts")],
        {
          env: { PATH: process.env.PATH, HOME: resolve(".data/grader-home") },
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      let text = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(Error("Assertion deadline exceeded"));
      }, 10000);
      child.stdout.on("data", (d) => {
        text += d;
        if (text.length > 50000) {
          child.kill("SIGKILL");
          reject(Error("Grader output limit exceeded"));
        }
      });
      child.on("error", reject);
      child.on("close", () => {
        clearTimeout(timer);
        try {
          done(JSON.parse(text.trim().split("\n").at(-1)!));
        } catch {
          reject(Error("Invalid grader response"));
        }
      });
      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify({ output, assertion }));
    });
    if (!Number.isFinite(result.score) || result.error)
      throw Error(result.error ?? "Invalid grader score");
    return {
      criterion: `promptfoo:${assertion.type}`,
      verdict: result.pass ? "pass" : "fail",
      reason: result.reason,
      evidence: ["output"],
    };
  } catch (e) {
    return {
      criterion: `promptfoo:${assertion.type}`,
      verdict: "unscored",
      reason: `Assertion engine error: ${String(e).slice(0, 300)}`,
    };
  }
}

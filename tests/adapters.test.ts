import { it, expect } from "vitest";
import { launchSpec, normalizeEvent } from "../packages/adapters/index.js";
it("keeps Pi error evidence and treats an error stop as failure even when the process exits zero", () => {
  const r = normalizeEvent(
    "pi",
    {
      type: "message_end",
      message: {
        role: "assistant",
        content: [],
        stopReason: "error",
        errorMessage: "No API key for evaluation",
      },
    },
    "csv-summary",
    1,
  );
  expect(r.event.text).toContain("No API key");
  expect((r as any).terminal).toBe("error");
});
it("uses native CLI argument arrays and only ephemeral relay credentials", () => {
  for (const host of ["codex", "claude", "pi"] as const) {
    const spec = launchSpec(
      host,
      "model",
      "opaque-token",
      "/skill-name do it",
      "openai",
    );
    expect(spec.args).not.toContain("real-key");
    expect(spec.env.HOME).toBe("/home/agent");
    expect(spec.args.join(" ")).not.toContain("resume");
    expect(JSON.stringify(spec)).toContain("opaque-token");
  }
  const pi = launchSpec(
    "pi",
    "model",
    "token",
    "- malicious argument",
    "openai",
  );
  expect(pi.args).toContain("--");
  expect(pi.args.at(-1)).toBe("- malicious argument");
});
it("does not infer activation from failed reads or prose", () => {
  expect(
    normalizeEvent(
      "codex",
      {
        type: "item.completed",
        item: { type: "agent_message", text: "I used SKILL.md" },
      },
      "csv-summary",
      1,
    ).activation,
  ).toBeUndefined();
  expect(
    normalizeEvent(
      "claude",
      {
        type: "assistant",
        message: {
          content: [
            {
              type: "tool_use",
              name: "Skill",
              input: { skill: "csv-summary" },
            },
          ],
        },
      },
      "csv-summary",
      1,
    ).activation,
  ).toBe(true);
  expect(
    normalizeEvent(
      "pi",
      {
        type: "tool_execution_end",
        toolName: "read",
        args: { path: "/workspace/.agents/skills/csv-summary/SKILL.md" },
        isError: true,
      },
      "csv-summary",
      1,
    ).activation,
  ).toBeUndefined();
});

import type { Event } from "../contracts/index.js";
export type Host = "codex" | "claude" | "pi";
export function launchSpec(
  host: Host,
  model: string,
  token: string,
  prompt: string,
  provider: "openai" | "anthropic",
  skillName?: string,
) {
  const env: Record<string, string> = {
    HOME: "/home/agent",
    EVAL_TOKEN: token,
    EVAL_MODEL: model,
    EVAL_PROVIDER: provider,
    NO_COLOR: "1",
    DO_NOT_TRACK: "1",
    DISABLE_TELEMETRY: "1",
    PI_TELEMETRY: "0",
    PI_OFFLINE: "1",
  };
  if (host === "codex")
    return {
      command: "codex",
      env,
      args: [
        "exec",
        "--ignore-user-config",
        "--ignore-rules",
        "--ephemeral",
        "--skip-git-repo-check",
        "--json",
        "--model",
        model,
        "--dangerously-bypass-approvals-and-sandbox",
        "-c",
        'web_search="disabled"',
        "-c",
        'model_provider="evaluation"',
        "-c",
        'model_providers.evaluation.name="Evaluation relay"',
        "-c",
        'model_providers.evaluation.base_url="http://relay:8787/v1"',
        "-c",
        'model_providers.evaluation.env_key="EVAL_TOKEN"',
        "-c",
        'model_providers.evaluation.wire_api="responses"',
        "--",
        prompt,
      ],
    };
  if (host === "claude") {
    env.ANTHROPIC_API_KEY = token;
    env.ANTHROPIC_BASE_URL = "http://relay:8787";
    env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
    return {
      command: "claude",
      env,
      args: [
        "-p",
        "--verbose",
        "--output-format",
        "stream-json",
        "--model",
        model,
        "--no-session-persistence",
        "--dangerously-skip-permissions",
        "--strict-mcp-config",
        "--mcp-config",
        '{"mcpServers":{}}',
        "--settings",
        '{"disableAllHooks":true}',
        "--",
        prompt,
      ],
    };
  }
  return {
    command: "pi",
    env,
    args: [
      "--mode",
      "json",
      "--no-session",
      "--no-skills",
      ...(skillName
        ? ["--skill", `/workspace/.agents/skills/${skillName}`]
        : []),
      "--no-extensions",
      "--no-mcp",
      "--no-context-files",
      "--no-prompt-templates",
      "--no-themes",
      "--offline",
      "--provider",
      "evaluation",
      "--model",
      model,
      "--",
      prompt,
    ],
  };
}
export function normalizeEvent(
  host: Host,
  raw: any,
  skillName: string,
  seq: number,
): {
  event: Event;
  activation?: boolean;
  terminal?: "success" | "error";
  error?: string;
} {
  let activation: boolean | undefined,
    certainty: Event["certainty"] = "unknown";
  const path = `/skills/${skillName}/SKILL.md`;
  if (host === "claude") {
    for (const c of raw.message?.content ?? [])
      if (
        c.type === "tool_use" &&
        c.name === "Skill" &&
        (c.input?.skill === skillName ||
          c.input?.skill?.endsWith(`:${skillName}`))
      ) {
        activation = true;
        certainty = "native";
      }
  }
  if (
    host === "pi" &&
    raw.type === "tool_execution_end" &&
    !raw.isError &&
    raw.toolName === "read" &&
    String(raw.args?.path ?? "").endsWith(path)
  ) {
    activation = true;
    certainty = "read-proxy";
  }
  if (
    host === "codex" &&
    raw.type === "item.completed" &&
    raw.item?.type === "command_execution" &&
    raw.item?.exit_code === 0
  ) {
    const c = String(raw.item.command ?? "");
    if (
      /\b(cat|sed|head)\s/.test(c) &&
      c.includes(path) &&
      !c.includes("echo ")
    ) {
      activation = true;
      certainty = "read-proxy";
    }
  }
  let text =
    raw.item?.text ??
    raw.message?.content
      ?.filter?.((c: any) => c.type === "text")
      .map((c: any) => c.text)
      .join("\n") ??
    raw.result ??
    JSON.stringify(raw);
  const error =
    raw.message?.errorMessage ??
    raw.error?.message ??
    (host === "claude" && raw.type === "result" && raw.is_error
      ? raw.result
      : undefined);
  if (!text || error) text = error ?? JSON.stringify(raw);
  const terminal =
    host === "codex"
      ? raw.type === "turn.failed"
        ? "error"
        : raw.type === "turn.completed"
          ? "success"
          : undefined
      : host === "claude" && raw.type === "result"
        ? raw.is_error
          ? "error"
          : "success"
        : host === "pi" &&
            raw.type === "message_end" &&
            raw.message?.role === "assistant"
          ? ["error", "aborted"].includes(raw.message.stopReason)
            ? "error"
            : raw.message.stopReason === "stop"
              ? "success"
              : undefined
          : undefined;
  return {
    activation,
    terminal,
    error,
    event: {
      seq,
      type: activation ? "skill.loaded" : (raw.type ?? "adapter.unknown_event"),
      text: String(text).slice(0, 5000),
      certainty,
      source: `stdout:${seq}`,
    },
  };
}

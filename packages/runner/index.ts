import { spawn } from "node:child_process";
import {
  mkdir,
  writeFile,
  readFile,
  cp,
  readdir,
  lstat,
  chmod,
} from "node:fs/promises";
import { join, resolve, relative } from "node:path";
import { randomUUID } from "node:crypto";
import { launchSpec, normalizeEvent, type Host } from "../adapters/index.js";
import type { Plan, Trial, Result, Event } from "../contracts/index.js";
import { gradeOutcome, gradeActivation, verdict } from "../graders/index.js";
import { stageSkill } from "../skills/index.js";
export const IMAGE = "private-skill-evaluator:0.1";
export function command(
  cmd: string,
  args: string[],
  timeout = 15000,
  signal?: AbortSignal,
  onLine?: (line: string) => void,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DOCKER_CONFIG: process.env.DOCKER_CONFIG,
      },
      signal,
    });
    let stdout = "",
      stderr = "",
      pending = "",
      overflow = false;
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    const append = (kind: "stdout" | "stderr", chunk: Buffer) => {
      const s = chunk.toString();
      if (stdout.length + stderr.length + s.length > 16 * 1024 * 1024) {
        overflow = true;
        child.kill("SIGKILL");
        return;
      }
      if (kind === "stdout") {
        stdout += s;
        pending += s;
        let n;
        while ((n = pending.indexOf("\n")) >= 0) {
          onLine?.(pending.slice(0, n));
          pending = pending.slice(n + 1);
        }
      } else stderr += s;
    };
    child.stdout.on("data", (d) => append("stdout", d));
    child.stderr.on("data", (d) => append("stderr", d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (overflow) reject(Error("Output exceeds 16 MiB; evidence incomplete"));
      else resolve({ stdout, stderr, code: code ?? -1 });
    });
  });
}
export async function dockerReadiness() {
  try {
    const d = await command(
      "docker",
      ["info", "--format", "{{.ServerVersion}}"],
      5000,
    );
    if (d.code !== 0)
      return {
        ready: false,
        message: "Docker Desktop chưa chạy hoặc không truy cập được",
      };
    const image = await command(
      "docker",
      ["image", "inspect", IMAGE, "--format", "{{.Id}}"],
      5000,
    );
    return {
      ready: image.code === 0,
      message:
        image.code === 0
          ? "Docker và image đã sẵn sàng"
          : "Cần build image: npm run setup:runtime",
      version: d.stdout.trim(),
      imageDigest: image.code === 0 ? image.stdout.trim() : null,
    };
  } catch {
    return {
      ready: false,
      message: "Không tìm thấy Docker hoặc daemon chưa chạy",
    };
  }
}
export async function runNative(
  plan: Plan,
  trial: Trial,
  options: {
    dataDir: string;
    relayPort: number;
    grantToken: string;
    provider: "openai" | "anthropic";
    signal: AbortSignal;
    onEvent?: (event: Event) => void;
  },
): Promise<Result> {
  const c = plan.suite.cases.find((c) => c.id === trial.caseId)!,
    host = plan.input.backend as Host;
  const root = join(options.dataDir, "trials", trial.id),
    workspace = join(root, "workspace"),
    outputDir = join(workspace, "output");
  await mkdir(outputDir, { recursive: true });
  await chmod(outputDir, 0o777);
  await mkdir(join(workspace, "input"), { recursive: true });
  if (c.input !== undefined)
    await writeFile(join(workspace, "input", "data.csv"), c.input, {
      mode: 0o444,
    });
  for (const f of c.fixtures ?? []) {
    const path = join(workspace, "input", f.path);
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, f.content, { mode: 0o444 });
  }
  const current = trial.arm === "previous" ? plan.previous : plan.skill;
  const skillName = trial.arm === "no-skill" ? undefined : current!.name;
  if (skillName) {
    const dest = join(
      workspace,
      host === "claude" ? ".claude/skills" : ".agents/skills",
      skillName,
    );
    await mkdir(resolve(dest, ".."), { recursive: true });
    await stageSkill(join(options.dataDir, "skills", current!.id), dest);
  }
  let prompt = c.prompt;
  if (c.mode === "explicit" && skillName)
    prompt =
      (host === "codex"
        ? `$${skillName}`
        : host === "claude"
          ? `/${skillName}`
          : `/skill:${skillName}`) +
      " " +
      prompt;
  const spec = launchSpec(
      host,
      plan.input.model!,
      options.grantToken,
      prompt,
      options.provider,
      skillName,
    ),
    network = `ev-net-${trial.id}`,
    agent = `ev-agent-${trial.id}`,
    relay = `ev-relay-${trial.id}`;
  const events: Event[] = [];
  const start = Date.now();
  let activation: boolean | undefined;
  const pendingTools = new Map<string, any>();
  let runError: string | undefined,
    status: "pass" | "infra_error" | "agent_limit" = "pass";
  let terminalSeen = false;
  const emit = (e: Event) => {
    e.text = e.text.split(options.grantToken).join("[TRIAL_TOKEN]");
    events.push(e);
    options.onEvent?.(e);
  };
  const abort = () => {
    void command("docker", ["rm", "-f", agent], 5000).catch(() => {});
  };
  options.signal.addEventListener("abort", abort, { once: true });
  try {
    if (options.signal.aborted) throw Error("Cancelled");
    const net = await command("docker", [
      "network",
      "create",
      "--internal",
      network,
    ]);
    if (net.code !== 0) throw Error(net.stderr);
    const side = await command("docker", [
      "create",
      "--name",
      relay,
      "--network",
      network,
      "--network-alias",
      "relay",
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--pids-limit",
      "32",
      "--memory",
      "128m",
      "--add-host",
      "host.docker.internal:host-gateway",
      "-e",
      `RELAY_PORT=${options.relayPort}`,
      "--entrypoint",
      "node",
      IMAGE,
      "/opt/relay.mjs",
    ]);
    if (side.code !== 0) throw Error(side.stderr);
    const bridge = await command("docker", [
      "network",
      "connect",
      "bridge",
      relay,
    ]);
    if (bridge.code !== 0) throw Error(bridge.stderr);
    const s = await command("docker", ["start", relay]);
    if (s.code !== 0) throw Error(s.stderr);
    const envArgs = Object.entries(spec.env).flatMap(([k, v]) => [
      "-e",
      `${k}=${v}`,
    ]);
    const image = plan.runtime?.imageDigest ?? IMAGE;
    const launched = await command("docker", [
      "run",
      "--detach",
      "--name",
      agent,
      "--init",
      "--network",
      network,
      "--read-only",
      "--cap-drop",
      "ALL",
      "--security-opt",
      "no-new-privileges",
      "--pids-limit",
      "128",
      "--memory",
      "1g",
      "--cpus",
      "1",
      "--tmpfs",
      "/tmp:rw,nosuid,size=128m",
      "--tmpfs",
      "/home/agent:rw,nosuid,size=128m,uid=1000,gid=1000,mode=700",
      "--tmpfs",
      "/workspace/output:rw,nosuid,size=16m,uid=1000,gid=1000,mode=700",
      "--mount",
      `type=bind,src=${workspace},dst=/workspace,readonly`,
      "--workdir",
      "/workspace",
      ...envArgs,
      "--entrypoint",
      "node",
      image,
      "-e",
      "setInterval(()=>{},1000)",
    ]);
    if (launched.code !== 0) throw Error(launched.stderr);
    const result = await command(
      "docker",
      [
        "exec",
        agent,
        "node",
        "/opt/entrypoint.mjs",
        spec.command,
        ...spec.args,
      ],
      plan.input.timeoutSeconds * 1000,
      options.signal,
      (line) => {
        try {
          let raw = JSON.parse(line);
          if (host === "pi") {
            if (raw.type === "tool_execution_start")
              pendingTools.set(raw.toolCallId, raw.args);
            if (raw.type === "tool_execution_end")
              raw = { ...raw, args: pendingTools.get(raw.toolCallId) };
          }
          const mapped = normalizeEvent(
            host,
            raw,
            skillName ?? "__absent__",
            events.length + 1,
          );
          if (mapped.terminal === "success") terminalSeen = true;
          if (mapped.terminal === "error") {
            status = "infra_error";
            runError = mapped.error ?? mapped.event.text;
          }
          if (mapped.activation) activation = true;
          emit(mapped.event);
        } catch {
          emit({
            seq: events.length + 1,
            type: "adapter.unparsed",
            text: line.slice(0, 3000),
            certainty: "unknown",
          });
        }
      },
    );
    if (result.code !== 0) {
      status =
        Date.now() - start >= plan.input.timeoutSeconds * 1000
          ? "agent_limit"
          : "infra_error";
      runError = result.stderr.slice(-3000) || `Agent exit ${result.code}`;
      emit({ seq: events.length + 1, type: "process.error", text: runError });
    }
    if (result.code === 0 && !terminalSeen) {
      status = "infra_error";
      runError = "Không có terminal success event: trace chưa đầy đủ";
    }
    const collector = `const fs=require('fs'),path=require('path');for(const n of fs.readdirSync('/proc'))if(/^\\d+$/.test(n)&&Number(n)>1&&Number(n)!==process.pid)try{process.kill(Number(n),'SIGSTOP')}catch{}const root='/workspace/output',out=[];let total=0;function walk(dir,depth=0){if(depth>8)throw Error('Artifact depth limit');for(const n of fs.readdirSync(dir)){const p=path.join(dir,n),s=fs.lstatSync(p);if(s.isSymbolicLink()||s.nlink>1&&!s.isDirectory())throw Error('Unsafe artifact link');if(s.isDirectory())walk(p,depth+1);else if(s.isFile()){total+=s.size;if(total>10485760||out.length>=100)throw Error('Artifact quota exceeded');out.push({path:path.relative(root,p),data:fs.readFileSync(p).toString('base64')})}else throw Error('Unsupported artifact type')}}walk(root);console.log(JSON.stringify(out));`;
    const copied = await command(
      "docker",
      ["exec", agent, "node", "-e", collector],
      10000,
    );
    if (copied.code !== 0) throw Error(copied.stderr);
    const files = JSON.parse(copied.stdout);
    if (!Array.isArray(files) || files.length > 100)
      throw Error("Invalid artifact manifest");
    for (const f of files) {
      if (typeof f.path !== "string" || typeof f.data !== "string")
        throw Error("Invalid artifact");
      const to = resolve(outputDir, f.path);
      if (!to.startsWith(outputDir + "/")) throw Error("Unsafe artifact path");
      await mkdir(resolve(to, ".."), { recursive: true });
      await writeFile(to, Buffer.from(f.data, "base64"), { mode: 0o600 });
    }
  } catch (e) {
    status = "infra_error";
    runError = String(e);
  } finally {
    options.signal.removeEventListener("abort", abort);
    await command("docker", ["rm", "-f", agent, relay], 10000).catch(() => {});
    await command("docker", ["network", "rm", network], 10000).catch(() => {});
  }
  const artifacts: { path: string; size: number }[] = [];
  let bytes = 0;
  async function collect(dir: string, depth = 0) {
    if (depth > 8) throw Error("Artifact depth exceeded");
    for (const e of await readdir(dir)) {
      const p = join(dir, e),
        s = await lstat(p);
      if (s.isSymbolicLink() || (s.nlink > 1 && !s.isDirectory()))
        throw Error("Unsafe artifact link");
      if (s.isDirectory()) await collect(p, depth + 1);
      else if (s.isFile()) {
        bytes += s.size;
        if (bytes > 10 * 1024 * 1024 || artifacts.length >= 100)
          throw Error("Artifact quota exceeded");
        artifacts.push({ path: relative(outputDir, p), size: s.size });
      }
    }
  }
  let output: string | undefined;
  try {
    await collect(outputDir);
    const target = resolve(outputDir, c.outputPath);
    if (!target.startsWith(outputDir + "/"))
      throw Error("Unsafe artifact path");
    if (artifacts.some((a) => a.path === c.outputPath))
      output = (await readFile(target)).toString();
  } catch (e) {
    status = "infra_error";
    runError = String(e);
  }
  const scores = [
    gradeOutcome(c, output),
    gradeActivation(c.expectedActivation, activation, trial.arm),
  ];
  return {
    ...trial,
    status: options.signal.aborted
      ? "cancelled"
      : status === "pass"
        ? verdict(scores)
        : status,
    scores,
    events,
    output,
    activation,
    durationMs: Date.now() - start,
    costUsd: null,
    error: runError,
    artifacts,
  };
}

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Engine } from "../packages/core/engine.js";
import { createRelay } from "../packages/providers/index.js";
import { command, dockerReadiness, IMAGE } from "../packages/runner/index.js";
import { simulatedResponse } from "../tests/fixtures/upstream.js";
import { toolResponse } from "../tests/fixtures/tool-response.js";
const ready = await dockerReadiness();
if (!ready.ready) {
  console.error(`BLOCKED: ${ready.message}`);
  process.exit(2);
}
const data = await mkdtemp(join(tmpdir(), "skill-docker-"));
const engine = new Engine(data, process.cwd());
const evidence: any = {
  checkedAt: new Date().toISOString(),
  kind: "real-native-cli-with-simulated-provider",
  image: ready.imageDigest,
  routes: [],
  network: [],
};
let requests = 0;
let routeRequest = 0;
let currentBackend = "codex";
try {
  engine.relay = await createRelay(engine.profiles, {
    host: "0.0.0.0",
    testUpstream: async (url, init) => {
      requests++;
      const body = JSON.parse(String(init.body));
      routeRequest++;
      if (routeRequest === 1) {
        const tools = (body.tools ?? []).flatMap((t: any) =>
          t.type === "namespace"
            ? (t.tools ?? []).map((x: any) => ({ ...x, namespace: t.name }))
            : [t],
        );
        const tool = tools.find((t: any) =>
          /^(exec_command|shell_command|Bash|bash)$/.test(t.name),
        );
        if (!tool)
          throw Error(
            `Missing execution tool: ${tools.map((t: any) => t.name).join(",")}`,
          );
        const key = (tool.parameters ?? tool.input_schema)?.properties?.cmd
          ? "cmd"
          : "command";
        const skillRoot = currentBackend === "claude" ? ".claude" : ".agents";
        const cmd = `cat /workspace/${skillRoot}/skills/csv-summary/SKILL.md && printf '%s' '{"row_count":1,"total_cents":1}' > /workspace/output/result.json`;
        return toolResponse(url, body, tool, { [key]: cmd });
      }
      return simulatedResponse(url, body);
    },
  });
  const demo = await engine.demo();
  const suite = engine.saveSuite({
    schemaVersion: 1,
    id: randomUUID(),
    skillId: demo.skill.id,
    name: "Native transport control",
    approved: true,
    cases: [
      {
        id: "hello",
        name: "Native transport",
        prompt:
          "Read the csv-summary skill and write a summary of /workspace/input/data.csv to /workspace/output/result.json. Then reply Hello.",
        input: "item,amount_cents\nfixture,1\n",
        expected: { row_count: 1, total_cents: 1 },
        mode: "auto",
        outputPath: "result.json",
        commandGrader: {
          command: [
            "node",
            "-e",
            "const fs=require('fs'); const data=JSON.parse(fs.readFileSync('/artifacts/result.json','utf8')); process.exit(data.total_cents===1?0:1)",
          ],
          timeoutSeconds: 10,
        },
      },
    ],
  });
  for (const [backend, provider] of [
    ["codex", "openai"],
    ["claude", "anthropic"],
    ["pi", "openai"],
    ["pi", "anthropic"],
  ] as const) {
    const beforeRequests = requests;
    routeRequest = 0;
    currentBackend = backend;
    const p = engine.profile({
      name: `Control ${backend}-${provider}`,
      provider,
      model: "test-model",
      apiKey: "fake-upstream-secret-not-a-real-key",
      inputUsdPerMillion: 1,
      outputUsdPerMillion: 1,
    });
    const input = {
      skillId: demo.skill.id,
      suiteId: suite.id,
      backend,
      mode: "quick",
      profileId: p.id,
      model: p.model,
      budgetUsd: 1,
      timeoutSeconds: 45,
    };
    const plan = engine.preview(input);
    const run = await engine.start({ ...input, previewHash: plan.hash });
    await engine.wait(run.id);
    const result = engine.store.get<any>("runs", run.id);
    const first = result.results[0];
    const success =
      result.status === "completed" &&
      first?.status === "pass" &&
      requests > beforeRequests &&
      first?.events?.some((e: any) => /Hello/i.test(e.text));
    evidence.routes.push({
      backend,
      provider,
      success,
      requests: requests - beforeRequests,
      runStatus: result.status,
      trialStatus: first?.status,
      scores: first?.scores,
      output: first?.output,
      error: first?.error,
      events: first?.events?.map((e: any) => ({
        type: e.type,
        text: e.text.slice(0, 1200),
      })),
    });
    console.log(`${success ? "PASS" : "FAIL"} ${backend}/${provider}`);
  }
  const network = `ev-egress-${randomUUID()}`;
  await command("docker", ["network", "create", "--internal", network]);
  try {
    for (const target of [
      "https://example.com",
      "http://host.docker.internal:4310",
    ]) {
      const r = await command(
        "docker",
        [
          "run",
          "--rm",
          "--network",
          network,
          "--read-only",
          "--cap-drop",
          "ALL",
          IMAGE,
          "node",
          "-e",
          `fetch(${JSON.stringify(target)},{signal:AbortSignal.timeout(2500)}).then(()=>process.exit(1)).catch(()=>process.exit(0))`,
        ],
        10000,
      );
      evidence.network.push({ target, blocked: r.code === 0 });
      console.log(`${r.code === 0 ? "PASS" : "FAIL"} denied ${target}`);
    }
  } finally {
    await command("docker", ["network", "rm", network]);
  }
  evidence.requests = requests;
  evidence.success =
    evidence.routes.every((r: any) => r.success) &&
    evidence.network.every((r: any) => r.blocked) &&
    requests >= 4;
  await writeFile(
    join(process.cwd(), "docs", "docker-verification.json"),
    JSON.stringify(evidence, null, 2) + "\n",
  );
  if (!evidence.success) process.exitCode = 1;
} finally {
  await engine.close();
  await rm(data, { recursive: true, force: true });
}

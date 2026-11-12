import { Engine } from "../packages/core/engine.js";
import { resolve } from "node:path";
const arg = (name: string) => process.argv[process.argv.indexOf(name) + 1];
const route = arg("--route");
const budget = Number(arg("--budget-usd"));
const key = process.env.EVAL_LIVE_API_KEY,
  model = process.env.EVAL_LIVE_MODEL;
const inputRate = Number(process.env.EVAL_LIVE_INPUT_RATE),
  outputRate = Number(process.env.EVAL_LIVE_OUTPUT_RATE);
if (
  !process.argv.includes("--route") ||
  !["codex-openai", "claude-anthropic", "pi-openai", "pi-anthropic"].includes(
    route,
  ) ||
  !process.argv.includes("--budget-usd") ||
  !budget ||
  !key ||
  !model ||
  !inputRate ||
  !outputRate
) {
  console.error(
    "BLOCKED: specify --route and --budget-usd, plus EVAL_LIVE_API_KEY, EVAL_LIVE_MODEL, EVAL_LIVE_INPUT_RATE, EVAL_LIVE_OUTPUT_RATE. No inference was started.",
  );
  process.exit(2);
}
const [backend, provider] = route.split("-");
const engine = new Engine(resolve(".data/live-acceptance"), process.cwd());
try {
  const p = engine.profile({
    name: "Explicit live acceptance",
    provider,
    model,
    apiKey: key,
    inputUsdPerMillion: inputRate,
    outputUsdPerMillion: outputRate,
  });
  const demo = await engine.demo();
  const input = {
    skillId: demo.skill.id,
    suiteId: demo.suite.id,
    mode: "quick",
    backend,
    profileId: p.id,
    model,
    budgetUsd: budget,
  };
  const plan = engine.preview(input);
  console.log(
    `Explicit live smoke: ${plan.trials.length} native trials; max budget $${budget}.`,
  );
  const run = await engine.start({ ...input, previewHash: plan.hash });
  await engine.wait(run.id);
  const result = engine.store.get<any>("runs", run.id);
  console.log(
    JSON.stringify(
      { id: result.id, status: result.status, metrics: result.metrics },
      null,
      2,
    ),
  );
  if (
    result.status !== "completed" ||
    result.metrics.scored !== plan.trials.length
  )
    process.exitCode = 2;
  else if (result.metrics.failed) process.exitCode = 1;
} finally {
  await engine.close();
}

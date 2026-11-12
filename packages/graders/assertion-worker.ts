import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { syncBuiltinESMExports } from "node:module";
const denied = () => {
  throw Error("Network is disabled in the assertion worker");
};
for (const [module, keys] of [
  [http, ["request", "get"]],
  [https, ["request", "get"]],
  [net, ["connect", "createConnection"]],
  [tls, ["connect"]],
] as [any, string[]][])
  for (const key of keys) module[key] = denied;
globalThis.fetch = async () => denied();
syncBuiltinESMExports();
process.env.PROMPTFOO_DISABLE_TELEMETRY = "1";
process.env.PROMPTFOO_DISABLE_UPDATE = "1";
process.env.PROMPTFOO_DISABLE_REDTEAM_REMOTE_GENERATION = "true";
process.env.PROMPTFOO_CONFIG_DIR = resolve(".data/grader-config");
mkdirSync(process.env.PROMPTFOO_CONFIG_DIR, { recursive: true });
let input = "";
for await (const part of process.stdin) {
  input += part;
  if (input.length > 12000000) process.exit(2);
}
try {
  const { output, assertion } = JSON.parse(input);
  const { assertions } = await import("promptfoo");
  const r = await assertions.runAssertion({
    assertion,
    test: { vars: {} },
    providerResponse: { output },
  });
  console.log(
    JSON.stringify({ pass: r.pass, score: r.score, reason: r.reason }),
  );
} catch (e) {
  console.log(JSON.stringify({ error: String(e).slice(0, 300) }));
  process.exitCode = 1;
}

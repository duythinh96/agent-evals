import { z } from "zod";
import { writeFile } from "node:fs/promises";
import { suiteSchema, runSchema } from "../packages/contracts/index.js";
const object = { type: "object", additionalProperties: true };
const schemas: any = {
  Suite: z.toJSONSchema(suiteSchema),
  RunInput: z.toJSONSchema(runSchema),
  Run: object,
  State: object,
  Plan: object,
};
const paths: Record<string, any> = {};
function route(
  path: string,
  method: string,
  summary: string,
  body?: any,
  status = "200",
) {
  const parameters = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  paths[path] ??= {};
  paths[path][method] = {
    summary,
    parameters,
    security: [{ session: [] }],
    ...(body
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: body } },
          },
        }
      : {}),
    responses: {
      [status]: { description: "Success" },
      "400": { description: "Invalid input, missing record or not ready" },
      "401": { description: "Session token required" },
      "403": { description: "Host/Origin forbidden" },
    },
  };
}
route(
  "/api/state",
  "get",
  "Local skills, suites, masked profiles and run summaries",
);
route("/api/diagnostics", "get", "Docker and runtime readiness (no inference)");
route(
  "/api/demo",
  "post",
  "Create synthetic demo skill and suite (no inference)",
  object,
);
route(
  "/api/skills",
  "post",
  "Import local directory or create SKILL.md snapshot",
  {
    type: "object",
    properties: { path: { type: "string" }, content: { type: "string" } },
    description:
      "Provide path or content; paths must be under configured import root.",
  },
);
route("/api/suites", "post", "Save and validate suite", {
  $ref: "#/components/schemas/Suite",
});
route("/api/profiles", "post", "Create memory-only credential profile", {
  type: "object",
  required: [
    "name",
    "provider",
    "model",
    "apiKey",
    "inputUsdPerMillion",
    "outputUsdPerMillion",
  ],
  properties: {
    name: { type: "string" },
    provider: { enum: ["openai", "anthropic"] },
    model: { type: "string" },
    apiKey: { type: "string", writeOnly: true },
    inputUsdPerMillion: { type: "number", exclusiveMinimum: 0 },
    outputUsdPerMillion: { type: "number", exclusiveMinimum: 0 },
  },
});
route("/api/profiles/{id}", "delete", "Remove credential profile");
route("/api/preview", "post", "Freeze a proposed run, never inference", {
  $ref: "#/components/schemas/RunInput",
});
route(
  "/api/runs",
  "post",
  "Start explicitly previewed evaluation",
  { $ref: "#/components/schemas/RunInput" },
  "202",
);
paths["/api/runs"].post.responses["409"] = {
  description: "Stale preview digest",
};
route(
  "/api/runs/{id}",
  "get",
  "Run with immutable manifest, scores and evidence",
);
route("/api/runs/{id}", "delete", "Purge inactive run and artifacts");
route(
  "/api/runs/{id}/cancel",
  "post",
  "Cancel active run and revoke trial grants",
  object,
);
route(
  "/api/runs/{id}/review",
  "post",
  "Append annotation without replacing original score",
  {
    type: "object",
    required: ["trialId", "criterion", "verdict", "reason"],
    properties: {
      trialId: { type: "string" },
      criterion: { type: "string" },
      verdict: { enum: ["pass", "fail", "unscored"] },
      reason: { type: "string", maxLength: 2000 },
    },
  },
);
route("/api/compare", "post", "Compare runs with matched suite/config", {
  type: "object",
  required: ["candidateId", "baselineId"],
  properties: {
    candidateId: { type: "string" },
    baselineId: { type: "string" },
  },
});
route(
  "/api/runs/{id}/artifacts/{trial}",
  "get",
  "Read manifested artifact as text",
);
paths["/api/runs/{id}/artifacts/{trial}"].get.parameters.push({
  name: "path",
  in: "query",
  required: true,
  schema: { type: "string" },
});
route("/api/runs/{id}/export", "get", "Export private report");
paths["/api/runs/{id}/export"].get.parameters.push({
  name: "format",
  in: "query",
  schema: { enum: ["json", "markdown", "html"], default: "json" },
});
await writeFile(
  "docs/openapi.json",
  JSON.stringify(
    {
      openapi: "3.1.0",
      info: {
        title: "Skill Lab local API",
        version: "0.1.0",
        description:
          "Single-user loopback API. Per-launch session token from local bootstrap. No provider keys in responses.",
      },
      servers: [{ url: "http://127.0.0.1:4310" }],
      components: {
        securitySchemes: { session: { type: "http", scheme: "bearer" } },
        schemas,
      },
      paths,
    },
    null,
    2,
  ) + "\n",
);
console.log("Wrote docs/openapi.json");

import Fastify from "fastify";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { resolve } from "node:path";
import { Engine } from "../../packages/core/engine.js";
import { dockerReadiness } from "../../packages/runner/index.js";
import { compareReports } from "../../packages/core/index.js";
import type { Run } from "../../packages/contracts/index.js";
export async function createApp(
  options: { dataDir?: string; importRoot?: string; token?: string } = {},
) {
  const token = options.token ?? randomBytes(32).toString("hex"),
    engine = new Engine(
      options.dataDir ?? resolve(".data"),
      options.importRoot ?? process.env.SKILL_IMPORT_ROOT ?? process.cwd(),
    );
  const app = Fastify({ logger: false, bodyLimit: 6 * 1024 * 1024 });
  let diagnostics: Awaited<ReturnType<typeof dockerReadiness>> | undefined;
  const hosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  app.addHook("onRequest", async (req, reply) => {
    reply.header("cache-control", "no-store");
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("x-frame-options", "DENY");
    try {
      if (
        !hosts.has(new URL(`http://${req.headers.host ?? "invalid"}`).hostname)
      )
        return reply.code(403).send({ error: "Host not allowed" });
    } catch {
      return reply.code(403).send({ error: "Invalid host" });
    }
    const origin = req.headers.origin;
    if (origin) {
      try {
        const o = new URL(origin);
        if (!hosts.has(o.hostname) || o.host !== req.headers.host)
          return reply.code(403).send({ error: "Cross-origin request denied" });
      } catch {
        return reply.code(403).send({ error: "Invalid origin" });
      }
    }
    if (!req.url.startsWith("/api/")) return;
    const provided = String(req.headers.authorization ?? "").replace(
      /^Bearer /,
      "",
    );
    if (
      provided.length !== token.length ||
      !timingSafeEqual(Buffer.from(provided), Buffer.from(token))
    )
      return reply.code(401).send({ error: "Authentication required" });
  });
  app.setErrorHandler((error: any, _req, reply) =>
    reply.code(error.statusCode ?? 400).send({
      error: engine.profiles
        .redact(error.message ?? String(error))
        .slice(0, 1200),
    }),
  );
  app.get("/api/state", async () => ({
    skills: engine.store.list("skills"),
    suites: engine.store.list("suites"),
    profiles: engine.profiles.list(),
    runs: engine.store.list<Run>("runs").map((r) => ({
      id: r.id,
      name: r.name,
      status: r.status,
      executionBackend: r.executionBackend,
      createdAt: r.createdAt,
      metrics: r.metrics,
      skillId: r.plan.skill.id,
    })),
    importRoot: engine.importRoot,
    diagnostics,
    assertionEngine: "promptfoo 0.125.1 (allowlisted assertions)",
    privacy: "local-first; external provider sees live inference payload",
  }));
  app.get("/api/diagnostics", async () => {
    diagnostics = await dockerReadiness();
    return diagnostics;
  });
  app.post("/api/demo", async () => engine.demo());
  app.post("/api/skills", async (req) => engine.import(req.body as any));
  app.post("/api/suites", async (req) =>
    engine.saveSuite({
      ...(req.body as any),
      id: (req.body as any).id ?? randomUUID(),
    }),
  );
  app.post("/api/profiles", async (req) => engine.profile(req.body));
  app.delete<{ Params: { id: string } }>("/api/profiles/:id", async (req) => {
    engine.profiles.remove(req.params.id);
    engine.store.delete("profiles", req.params.id);
    return { ok: true };
  });
  app.post("/api/preview", async (req) => engine.preview(req.body));
  app.post("/api/runs", async (req, reply) => {
    const run = await engine.start(req.body);
    return reply.code(202).send({ id: run.id });
  });
  app.get<{ Params: { id: string } }>("/api/runs/:id", async (req) =>
    engine.store.get<Run>("runs", req.params.id),
  );
  app.post<{ Params: { id: string } }>("/api/runs/:id/cancel", async (req) => {
    engine.cancel(req.params.id);
    return { ok: true };
  });
  app.delete<{ Params: { id: string } }>("/api/runs/:id", async (req) => {
    await engine.purge(req.params.id);
    return { ok: true };
  });
  app.post<{ Params: { id: string } }>("/api/runs/:id/review", async (req) => {
    const body = req.body as any;
    if (
      !["pass", "fail", "unscored"].includes(body.verdict) ||
      typeof body.reason !== "string" ||
      body.reason.length > 2000
    )
      throw Error("Review không hợp lệ");
    const run = engine.store.get<Run>("runs", req.params.id);
    if (
      !run.results.some(
        (r) =>
          r.id === body.trialId &&
          r.scores.some((s) => s.criterion === body.criterion),
      )
    )
      throw Error("Score reference không tồn tại");
    run.reviews ??= [];
    run.reviews.push({
      criterion: body.criterion,
      trialId: body.trialId,
      verdict: body.verdict,
      reason: body.reason,
      at: new Date().toISOString(),
    });
    engine.store.put("runs", run.id, run);
    return run;
  });
  app.post("/api/compare", async (req) => {
    const b = req.body as any;
    return compareReports(
      engine.store.get("runs", b.candidateId),
      engine.store.get("runs", b.baselineId),
    );
  });
  app.get<{
    Params: { id: string; trial: string };
    Querystring: { path: string };
  }>("/api/runs/:id/artifacts/:trial", async (req, reply) =>
    reply
      .type("text/plain; charset=utf-8")
      .send(
        await engine.artifact(req.params.id, req.params.trial, req.query.path),
      ),
  );
  app.get<{ Params: { id: string }; Querystring: { format?: string } }>(
    "/api/runs/:id/export",
    async (req, reply) => {
      const run = engine.store.get<Run>("runs", req.params.id),
        format = req.query.format ?? "json";
      reply.header(
        "content-disposition",
        `attachment; filename="evaluation-${run.id}.${format === "html" ? "html" : format === "markdown" ? "md" : "json"}"`,
      );
      if (format === "html") {
        reply.header(
          "content-security-policy",
          "default-src 'none'; style-src 'unsafe-inline'",
        );
        return reply
          .type("text/html; charset=utf-8")
          .send(
            `<html lang="vi"><meta charset="utf-8"><title>Skill evaluation</title><style>body{max-width:1000px;margin:40px auto;font:15px system-ui}pre{white-space:pre-wrap}</style><h1>${escape(run.name)}</h1><p>Backend: ${escape(run.executionBackend)} — ${escape(run.status)}</p><pre>${escape(JSON.stringify(run, null, 2))}</pre></html>`,
          );
      }
      if (format === "markdown")
        return reply
          .type("text/markdown; charset=utf-8")
          .send(
            `# ${run.name.replace(/[\r\n]/g, " ")}\n\nBackend: ${run.executionBackend}\n\nStatus: ${run.status}\n\n\`\`\`json\n${JSON.stringify(run.metrics, null, 2)}\n\`\`\`\n\nEvidence trong JSON export của cùng run.`,
          );
      return reply.type("application/json").send(run);
    },
  );
  app.addHook("onClose", async () => engine.close());
  return { app, engine, token };
}
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

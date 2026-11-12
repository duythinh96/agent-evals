import { it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../apps/service/app.js";
it("cancels queued work without replay and rejects concurrent native starts during preflight", async () => {
  const root = mkdtempSync(join(tmpdir(), "eval-start-lock-"));
  const { app, engine } = await createApp({ dataDir: root });
  try {
    const demo = await engine.demo();
    const p = engine.profile({
      name: "Synthetic",
      provider: "openai",
      model: "test",
      apiKey: "fake-test-secret",
      inputUsdPerMillion: 1,
      outputUsdPerMillion: 1,
    });
    (engine as any).readiness = async () => {
      await new Promise((r) => setTimeout(r, 10));
      return {
        ready: true,
        message: "test",
        imageDigest: "synthetic-no-execution",
      };
    };
    const input = {
      skillId: demo.skill.id,
      suiteId: demo.suite.id,
      backend: "codex",
      profileId: p.id,
      model: "test",
      mode: "quick",
      budgetUsd: 1,
    };
    const plan = engine.preview(input);
    const settled = await Promise.allSettled([
      engine.start({ ...input, previewHash: plan.hash }),
      engine.start({ ...input, previewHash: plan.hash }),
    ]);
    expect(settled.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const success = settled.find(
      (r) => r.status === "fulfilled",
    ) as PromiseFulfilledResult<any>;
    engine.cancel(success.value.id);
    await engine.wait(success.value.id);
    expect(engine.store.get<any>("runs", success.value.id).status).toBe(
      "cancelled",
    );
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
it("protects localhost and completes a mock evaluation through actual HTTP workflows", async () => {
  const root = mkdtempSync(join(tmpdir(), "eval-app-"));
  const { app, engine, token } = await createApp({ dataDir: root });
  const headers = { authorization: `Bearer ${token}` };
  try {
    expect((await app.inject({ url: "/api/state" })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          url: "/api/state",
          headers: { ...headers, origin: "https://evil.test" },
        })
      ).statusCode,
    ).toBe(403);
    const demo = await app.inject({
      method: "POST",
      url: "/api/demo",
      headers,
    });
    expect(demo.statusCode).toBe(200);
    const data = demo.json();
    const input = {
      skillId: data.skill.id,
      suiteId: data.suite.id,
      backend: "mock",
      mode: "benchmark",
    };
    const preview = (
      await app.inject({
        method: "POST",
        url: "/api/preview",
        headers,
        payload: input,
      })
    ).json();
    expect(preview.trials).toHaveLength(30);
    expect(engine.active.size).toBe(0);
    const start = await app.inject({
      method: "POST",
      url: "/api/runs",
      headers,
      payload: { ...input, previewHash: preview.hash },
    });
    expect(start.statusCode).toBe(202);
    const id = start.json().id;
    await engine.wait(id);
    const result = (
      await app.inject({ url: `/api/runs/${id}`, headers })
    ).json();
    expect(result.status).toBe("completed");
    expect(result.results).toHaveLength(30);
    expect(result.executionBackend).toBe("mock");
    expect(result.metrics.coverage).toBe(1);
    expect(
      (await app.inject({ url: `/api/runs/${id}/export?format=html`, headers }))
        .headers["content-type"],
    ).toContain("text/html");
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/runs",
          headers,
          payload: { ...input, previewHash: "stale" },
        })
      ).statusCode,
    ).toBe(409);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
it("stores multiple masked keys in memory and never returns them", async () => {
  const root = mkdtempSync(join(tmpdir(), "eval-keys-"));
  const { app, token } = await createApp({ dataDir: root });
  const headers = { authorization: `Bearer ${token}` };
  try {
    for (const name of ["A", "B"]) {
      const r = await app.inject({
        method: "POST",
        url: "/api/profiles",
        headers,
        payload: {
          name,
          provider: "openai",
          apiKey: "test-secret-marker-12345678",
          model: "test-model",
          inputUsdPerMillion: 1,
          outputUsdPerMillion: 2,
        },
      });
      expect(r.statusCode).toBe(200);
      expect(r.body).not.toContain("test-secret-marker");
    }
    const state = await app.inject({ url: "/api/state", headers });
    expect(state.json().profiles).toHaveLength(2);
    expect(state.body).not.toContain("test-secret-marker");
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});

it("retains human reviews while the active run saves later trial results", async () => {
  const root = mkdtempSync(join(tmpdir(), "eval-review-"));
  const { app, engine, token } = await createApp({ dataDir: root });
  const headers = { authorization: `Bearer ${token}` };
  try {
    const demo = await engine.demo();
    const input = {
      skillId: demo.skill.id,
      suiteId: demo.suite.id,
      backend: "mock",
      mode: "benchmark",
    };
    const plan = engine.preview(input);
    const run = await engine.start({ ...input, previewHash: plan.hash });
    let current: any;
    for (let i = 0; i < 100; i++) {
      current = engine.store.get<any>("runs", run.id);
      if (current.results.length) break;
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(current.status).toBe("running");
    const trial = current.results[0];
    const reviewed = await app.inject({
      method: "POST",
      url: `/api/runs/${run.id}/review`,
      headers,
      payload: {
        trialId: trial.id,
        criterion: trial.scores[0].criterion,
        verdict: "fail",
        reason: "Human evidence",
      },
    });
    expect(reviewed.statusCode).toBe(200);
    await engine.wait(run.id);
    expect(engine.store.get<any>("runs", run.id).reviews).toHaveLength(1);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});

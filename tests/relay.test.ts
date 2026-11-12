import { it, expect } from "vitest";
import { Profiles, Quota, createRelay } from "../packages/providers/index.js";
it("redacts upstream credential echoes before the agent receives an error", async () => {
  const p = new Profiles();
  const key = "secret-echo-marker-012345";
  const profile = p.add({
    name: "Echo",
    provider: "openai",
    model: "test",
    apiKey: key,
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 1,
  });
  const relay = await createRelay(p, {
    testUpstream: async () =>
      new Response(`Invalid key: ${key}`, { status: 401 }),
  });
  try {
    const g = relay.grant(profile.id, "test", 1, 30);
    const r = await fetch(`${relay.url}/v1/responses`, {
      method: "POST",
      headers: { authorization: `Bearer ${g.token}` },
      body: JSON.stringify({
        model: "test",
        input: "hello",
        max_output_tokens: 1,
      }),
    });
    expect(r.status).toBe(401);
    expect(await r.text()).not.toContain(key);
  } finally {
    await relay.close();
  }
});
it("blocks versioned hosted tools before dispatching to Anthropic", async () => {
  const p = new Profiles();
  const profile = p.add({
    name: "Tool gate",
    provider: "anthropic",
    model: "test",
    apiKey: "dummy-key-value",
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 1,
  });
  let sent = 0;
  const relay = await createRelay(p, {
    testUpstream: async () => {
      sent++;
      return new Response("{}");
    },
  });
  try {
    const g = relay.grant(profile.id, "test", 1, 30);
    const r = await fetch(`${relay.url}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": g.token },
      body: JSON.stringify({
        model: "test",
        max_tokens: 10,
        messages: [],
        tools: [{ type: "web_search_20250305", name: "web_search" }],
      }),
    });
    expect(r.status).toBe(403);
    expect(sent).toBe(0);
  } finally {
    await relay.close();
  }
});
it("does not exceed the per-trial request quota through a transport retry", async () => {
  const p = new Profiles();
  const profile = p.add({
    name: "Limit",
    provider: "openai",
    model: "test",
    apiKey: "dummy-token-value",
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 1,
  });
  let requests = 0;
  const relay = await createRelay(p, {
    testUpstream: async () => {
      requests++;
      return requests === 20
        ? new Response("temporary unavailable", { status: 503 })
        : new Response(
            JSON.stringify({ usage: { input_tokens: 1, output_tokens: 1 } }),
          );
    },
  });
  try {
    const g = relay.grant(profile.id, "test", 10, 120);
    for (let i = 0; i < 20; i++)
      await fetch(`${relay.url}/v1/responses`, {
        method: "POST",
        headers: { authorization: `Bearer ${g.token}` },
        body: JSON.stringify({
          model: "test",
          input: "hello",
          max_output_tokens: 1,
        }),
      });
    expect(requests).toBe(20);
  } finally {
    await relay.close();
  }
});
it("accepts the Anthropic SDK beta query without allowing arbitrary routes", async () => {
  const p = new Profiles();
  const profile = p.add({
    name: "Anthropic",
    provider: "anthropic",
    model: "test",
    apiKey: "dummy-secret-value",
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 1,
  });
  const relay = await createRelay(p, {
    testUpstream: async () =>
      new Response(
        JSON.stringify({ usage: { input_tokens: 2, output_tokens: 1 } }),
      ),
  });
  try {
    const g = relay.grant(profile.id, "test", 1, 120);
    const r = await fetch(`${relay.url}/v1/messages?beta=true`, {
      method: "POST",
      headers: { "x-api-key": g.token, "content-type": "application/json" },
      body: JSON.stringify({ model: "test", max_tokens: 10, messages: [] }),
    });
    expect(r.status).toBe(200);
  } finally {
    await relay.close();
  }
});
it("reserves spend atomically and rejects unknown rates", () => {
  const q = new Quota(1);
  q.reserve(0.6);
  expect(() => q.reserve(0.6)).toThrow(/budget/i);
  q.settle(0.6, 0.1);
  expect(q.spent).toBe(0.1);
  expect(() => new Quota(0)).toThrow();
});
it("keeps upstream secrets out of public profiles and revokes grants", async () => {
  const p = new Profiles();
  const profile = p.add({
    name: "Test",
    provider: "openai",
    apiKey: "never-return-this-secret",
    model: "test",
    inputUsdPerMillion: 1,
    outputUsdPerMillion: 2,
  });
  expect(JSON.stringify(profile)).not.toContain("never-return");
  const relay = await createRelay(p, {
    testUpstream: async () =>
      new Response(
        JSON.stringify({ usage: { input_tokens: 2, output_tokens: 1 } }),
        { headers: { "content-type": "application/json" } },
      ),
  });
  try {
    const grant = relay.grant(profile.id, "test", 1, 120);
    const request = { model: "test", input: "hello", max_output_tokens: 5 };
    const r = await fetch(`${relay.url}/v1/responses`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${grant.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(request),
    });
    expect(r.status).toBe(200);
    const bad = await fetch(`${relay.url}/v1/responses`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${grant.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ ...request, model: "other" }),
    });
    expect(bad.status).toBe(403);
    relay.revoke(grant.token);
    expect(
      (
        await fetch(`${relay.url}/v1/responses`, {
          method: "POST",
          headers: { authorization: `Bearer ${grant.token}` },
          body: JSON.stringify(request),
        })
      ).status,
    ).toBe(401);
  } finally {
    await relay.close();
  }
});

it("rejects remote MCP, extra completions and non-text metered output before dispatch", async () => {
  const profiles = new Profiles();
  let sent = 0;
  const relay = await createRelay(profiles, {
    testUpstream: async () => {
      sent++;
      return new Response("{}");
    },
  });
  try {
    for (const [provider, path, extra] of [
      [
        "anthropic",
        "/v1/messages",
        {
          mcp_servers: [
            { type: "url", url: "https://example.com/mcp", name: "remote" },
          ],
        },
      ],
      ["openai", "/v1/chat/completions", { n: 100 }],
      [
        "openai",
        "/v1/chat/completions",
        {
          modalities: ["text", "audio"],
          audio: { voice: "alloy", format: "wav" },
        },
      ],
      [
        "anthropic",
        "/v1/messages",
        { context_management: { edits: [{ type: "compact_20260112" }] } },
      ],
      [
        "openai",
        "/v1/responses",
        {
          input: [
            {
              role: "user",
              content: [
                { type: "input_image", image_url: "https://example.com/image" },
              ],
            },
          ],
        },
      ],
    ] as const) {
      const p = profiles.add({
        name: "Policy",
        provider,
        model: "test",
        apiKey: "test-secret-value",
        inputUsdPerMillion: 1,
        outputUsdPerMillion: 1,
      });
      const g = relay.grant(p.id, "test", 1, 30);
      const response = await fetch(relay.url + path, {
        method: "POST",
        headers: { authorization: `Bearer ${g.token}` },
        body: JSON.stringify({
          model: "test",
          messages: [],
          max_tokens: 10,
          ...extra,
        }),
      });
      expect(response.status).toBe(403);
    }
    expect(sent).toBe(0);
  } finally {
    await relay.close();
  }
});

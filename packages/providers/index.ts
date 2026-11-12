import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Profile } from "../contracts/index.js";
const profileSchema = z.object({
  name: z.string().min(1).max(100),
  provider: z.enum(["openai", "anthropic"]),
  model: z.string().min(1).max(200),
  apiKey: z.string().min(8).max(1000),
  inputUsdPerMillion: z.number().positive().max(10000),
  outputUsdPerMillion: z.number().positive().max(10000),
});
export class Profiles {
  records = new Map<string, Profile>();
  private secrets = new Map<string, string>();
  add(raw: unknown): Profile {
    const p = profileSchema.parse(raw);
    const id = randomUUID(),
      profile: Profile = {
        id,
        name: p.name,
        provider: p.provider,
        model: p.model,
        maskedKey: `••••${p.apiKey.slice(-4)}`,
        inputUsdPerMillion: p.inputUsdPerMillion,
        outputUsdPerMillion: p.outputUsdPerMillion,
        available: true,
        createdAt: new Date().toISOString(),
      };
    this.records.set(id, profile);
    this.secrets.set(id, p.apiKey);
    return { ...profile };
  }
  list() {
    return [...this.records.values()].map((p) => ({
      ...p,
      available: this.secrets.has(p.id),
    }));
  }
  get(id: string) {
    const p = this.records.get(id);
    if (!p || !this.secrets.has(id))
      throw Error("Profile cần nhập lại API key cho phiên hiện tại");
    return p;
  }
  secret(id: string) {
    this.get(id);
    return this.secrets.get(id)!;
  }
  remove(id: string) {
    this.records.delete(id);
    this.secrets.delete(id);
  }
  redact(text: string) {
    for (const secret of this.secrets.values())
      text = text.split(secret).join("[REDACTED]");
    return text.replace(/(?:sk-ant-|sk-proj-)[A-Za-z0-9_-]{8,}/g, "[REDACTED]");
  }
}
export class Quota {
  spent = 0;
  reserved = 0;
  unknown = false;
  requests = 0;
  constructor(public budget: number) {
    if (!(budget > 0 && Number.isFinite(budget)))
      throw Error("Budget phải lớn hơn 0");
  }
  reserve(amount: number) {
    if (
      !Number.isFinite(amount) ||
      amount < 0 ||
      this.spent + this.reserved + amount > this.budget + 1e-12
    )
      throw Error("Budget không đủ cho request tiếp theo");
    this.reserved += amount;
    this.requests++;
  }
  settle(reserved: number, actual: number | null) {
    if (actual === null) {
      this.unknown = true;
      return;
    }
    this.reserved = Math.max(0, this.reserved - reserved);
    this.spent += actual;
  }
}
interface Grant {
  token: string;
  profileId: string;
  model: string;
  expires: number;
  quota: Quota;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  controllers: Set<AbortController>;
  revoked: boolean;
}
interface RelayOptions {
  host?: string;
  testUpstream?: (url: string, init: RequestInit) => Promise<Response>;
}
export async function createRelay(
  profiles: Profiles,
  options: RelayOptions = {},
) {
  const grants = new Map<string, Grant>();
  const send = (res: ServerResponse, status: number, message: string) => {
    if (!res.headersSent) {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message } }));
    } else res.end();
  };
  const server = createServer(
    async (req: IncomingMessage, res: ServerResponse) => {
      const token =
        String(req.headers.authorization ?? "").replace(/^Bearer /, "") ||
        String(req.headers["x-api-key"] ?? "");
      const g = grants.get(token);
      if (!g || g.revoked || g.expires < Date.now())
        return send(res, 401, "Invalid trial token");
      let reserved = 0;
      const controller = new AbortController();
      g.controllers.add(controller);
      res.on("close", () => {
        if (!res.writableEnded) controller.abort();
      });
      try {
        const profile = profiles.get(g.profileId);
        const requested = new URL(req.url ?? "/", "http://relay");
        const path = requested.pathname;
        if (
          [...requested.searchParams].some(
            ([k, v]) =>
              !(
                profile.provider === "anthropic" &&
                k === "beta" &&
                v === "true"
              ),
          )
        )
          return send(res, 403, "Query not allowed");
        const allowed =
          profile.provider === "openai"
            ? ["/v1/responses", "/v1/chat/completions"]
            : ["/v1/messages"];
        if (req.method !== "POST" || !allowed.includes(path))
          return send(res, 403, "Route not allowed");
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 512000) throw Error("Request vượt giới hạn context");
          chunks.push(Buffer.from(chunk));
        }
        const body = JSON.parse(Buffer.concat(chunks).toString());
        if (body.model !== g.model) return send(res, 403, "Model not allowed");
        // Explicit text/tool API contracts prevent provider-side execution,
        // remote state retrieval, and pricing modes outside our reservation.
        const commonFields = [
          "model",
          "tools",
          "tool_choice",
          "stream",
          "temperature",
          "top_p",
          "metadata",
          "service_tier",
        ];
        const fields = new Set([
          ...commonFields,
          ...(profile.provider === "anthropic"
            ? [
                "messages",
                "system",
                "max_tokens",
                "stop_sequences",
                "top_k",
                "thinking",
                "output_config",
                "cache_control",
                "context_management",
              ]
            : path === "/v1/responses"
              ? [
                  "input",
                  "instructions",
                  "client_metadata",
                  "parallel_tool_calls",
                  "reasoning",
                  "text",
                  "stream_options",
                  "max_output_tokens",
                  "store",
                  "include",
                  "prompt_cache_key",
                  "prompt_cache_retention",
                  "safety_identifier",
                  "truncation",
                ]
              : [
                  "messages",
                  "max_tokens",
                  "max_completion_tokens",
                  "n",
                  "stop",
                  "frequency_penalty",
                  "presence_penalty",
                  "seed",
                  "response_format",
                  "parallel_tool_calls",
                  "stream_options",
                  "store",
                  "reasoning_effort",
                  "user",
                ]),
        ]);
        if (Object.keys(body).some((key) => !fields.has(key)))
          return send(
            res,
            403,
            "Request field not allowed: " +
              Object.keys(body)
                .filter((key) => !fields.has(key))
                .map((key) => key.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 80))
                .join(", "),
          );
        if (
          body.context_management &&
          (!Array.isArray(body.context_management.edits) ||
            body.context_management.edits.some(
              (edit: any) =>
                ![
                  "clear_tool_uses_20250919",
                  "clear_thinking_20251015",
                ].includes(edit?.type),
            ))
        )
          return send(res, 403, "Context edit not allowed");
        const hasMedia = (value: any): boolean => {
          if (!value || typeof value !== "object") return false;
          if (
            [
              "image",
              "document",
              "input_image",
              "input_audio",
              "image_url",
              "audio",
              "video",
              "input_file",
            ].includes(value.type)
          )
            return true;
          return Object.values(value).some(hasMedia);
        };
        if ([body.input, body.messages, body.system].some(hasMedia))
          return send(res, 403, "Only text content allowed");
        if (body.n !== undefined && body.n !== 1)
          return send(res, 403, "Only one completion allowed");
        if (
          body.service_tier !== undefined &&
          body.service_tier !==
            (profile.provider === "openai" ? "default" : "standard")
        )
          return send(res, 403, "Pricing tier not allowed");

        if (g.requests >= 20)
          return send(res, 429, "Trial request quota exceeded");
        const allowedTools = (tools: any[]): boolean =>
          tools.every(
            (t) =>
              typeof t === "object" &&
              t !== null &&
              ((t.type === "namespace" &&
                Array.isArray(t.tools) &&
                allowedTools(t.tools)) ||
                ["function", "custom", undefined].includes(t.type)),
          );
        if (
          body.tools &&
          (!Array.isArray(body.tools) || !allowedTools(body.tools))
        )
          return send(res, 403, "Hosted tools not allowed");
        const max =
          profile.provider === "anthropic"
            ? Math.min(body.max_tokens ?? 4096, 4096)
            : Math.min(
                body.max_output_tokens ?? body.max_completion_tokens ?? 4096,
                4096,
              );
        if (!Number.isInteger(max) || max <= 0)
          throw Error("Invalid token bound");
        if (profile.provider === "anthropic") body.max_tokens = max;
        else if (path === "/v1/responses") {
          body.max_output_tokens = max;
          body.store = false;
        } else {
          delete body.max_tokens;
          body.max_completion_tokens = max;
          body.store = false;
        }
        reserved =
          ((size + 8192) * profile.inputUsdPerMillion +
            max * profile.outputUsdPerMillion) /
          1e6;
        g.quota.reserve(reserved);
        g.requests++;
        const url =
          (profile.provider === "openai"
            ? "https://api.openai.com"
            : "https://api.anthropic.com") +
          path +
          requested.search;
        const headers: Record<string, string> = {
          "content-type": "application/json",
          ...(profile.provider === "openai"
            ? { authorization: `Bearer ${profiles.secret(g.profileId)}` }
            : {
                "x-api-key": profiles.secret(g.profileId),
                "anthropic-version": "2023-06-01",
                ...(typeof req.headers["anthropic-beta"] === "string"
                  ? {
                      "anthropic-beta": req.headers["anthropic-beta"].slice(
                        0,
                        2000,
                      ),
                    }
                  : {}),
              }),
        };
        const timer = setTimeout(
          () => controller.abort(),
          Math.max(1, Math.min(g.expires - Date.now(), 120000)),
        );
        try {
          const fetcher = options.testUpstream ?? fetch;
          let response = await fetcher(url, {
            method: "POST",
            headers,
            body: JSON.stringify(body),
            signal: controller.signal,
            redirect: "error",
          });
          if ([429, 500, 502, 503, 504].includes(response.status)) {
            const errorText = await response.text();
            if (
              !/quota|billing|credit|budget|authentication|permission/i.test(
                errorText,
              ) &&
              !controller.signal.aborted
            ) {
              if (g.requests >= 20) {
                g.quota.settle(reserved, null);
                return send(res, 429, "Trial request quota exceeded");
              }
              await new Promise((r) => setTimeout(r, 250));
              g.quota.reserve(reserved);
              g.requests++;
              response = await fetcher(url, {
                method: "POST",
                headers,
                body: JSON.stringify(body),
                signal: controller.signal,
                redirect: "error",
              });
              g.quota.settle(reserved, null);
            } else {
              g.quota.settle(reserved, null);
              return send(
                res,
                response.status,
                profiles.redact(errorText.slice(0, 500)),
              );
            }
          }
          if (!response.ok) {
            const error = profiles.redact(
              (await response.text()).slice(0, 10000),
            );
            g.quota.settle(reserved, null);
            return send(res, response.status, error.slice(0, 1000));
          }
          res.writeHead(response.status, {
            "content-type":
              response.headers.get("content-type") ?? "application/json",
            "cache-control": "no-store",
          });
          let text = "",
            overflow = false;
          const decoder = new TextDecoder();
          for await (const chunk of response.body ?? ([] as any)) {
            const str = decoder.decode(chunk, { stream: true });
            if (text.length < 16 * 1024 * 1024) text += str;
            else overflow = true;
            res.write(chunk);
          }
          res.end();
          let input: number | undefined, output: number | undefined;
          const capture = (obj: any) => {
            const u = obj?.response?.usage ?? obj?.usage ?? obj?.message?.usage;
            if (u) {
              if (typeof (u.input_tokens ?? u.prompt_tokens) === "number")
                input = u.input_tokens ?? u.prompt_tokens;
              if (typeof (u.output_tokens ?? u.completion_tokens) === "number")
                output = u.output_tokens ?? u.completion_tokens;
            }
          };
          if (!overflow) {
            try {
              capture(JSON.parse(text));
            } catch {
              for (const line of text.split("\n"))
                if (line.startsWith("data: "))
                  try {
                    capture(JSON.parse(line.slice(6)));
                  } catch {}
            }
          }
          if (response.ok && input !== undefined && output !== undefined) {
            g.inputTokens += input;
            g.outputTokens += output;
            g.quota.settle(
              reserved,
              (input * profile.inputUsdPerMillion +
                output * profile.outputUsdPerMillion) /
                1e6,
            );
          } else g.quota.settle(reserved, null);
        } finally {
          clearTimeout(timer);
        }
      } catch (e) {
        if (reserved) g.quota.settle(reserved, null);
        send(
          res,
          /budget|quota/i.test(String(e)) ? 429 : 502,
          profiles.redact(String(e).slice(0, 500)),
        );
      } finally {
        g.controllers.delete(controller);
      }
    },
  );
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, options.host ?? "127.0.0.1", () => resolve());
  });
  const port = (server.address() as any).port;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    grant(
      profileId: string,
      model: string,
      budget: number,
      timeoutSeconds: number,
      sharedQuota?: Quota,
    ) {
      profiles.get(profileId);
      const g: Grant = {
        token: randomBytes(32).toString("hex"),
        profileId,
        model,
        expires: Date.now() + (timeoutSeconds + 30) * 1000,
        quota: sharedQuota ?? new Quota(budget),
        requests: 0,
        inputTokens: 0,
        outputTokens: 0,
        controllers: new Set(),
        revoked: false,
      };
      grants.set(g.token, g);
      return g;
    },
    revoke(token: string) {
      const g = grants.get(token);
      if (g) {
        g.revoked = true;
        for (const c of g.controllers) c.abort();
      }
    },
    async close() {
      for (const g of grants.values()) {
        g.revoked = true;
        for (const c of g.controllers) c.abort();
      }
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

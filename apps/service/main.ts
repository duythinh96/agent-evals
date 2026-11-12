import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createApp } from "./app.js";
const { app, token } = await createApp({
  dataDir: process.env.EVAL_DATA_DIR ?? resolve(".data"),
});
const port = Number(process.env.EVAL_PORT ?? 4310);
const production = process.argv.includes("--production");
if (production) {
  const staticPlugin = (await import("@fastify/static")).default;
  await app.register(staticPlugin, {
    root: resolve("dist/web"),
    prefix: "/assets/",
    wildcard: true,
    serve: false,
  });
  app.get("/assets/*", async (req, reply) =>
    reply.sendFile(`assets/${(req.params as any)["*"]}`),
  );
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith("/api/"))
      return reply.code(404).send({ error: "Not found" });
    const html = await readFile(resolve("dist/web/index.html"), "utf8");
    reply.type("text/html").send(html.replace("__SESSION_TOKEN__", token));
  });
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true, hmr: { server: app.server } },
    appType: "custom",
  });
  app.addHook("onClose", () => vite.close());
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith("/api/"))
      return reply.code(404).send({ error: "Not found" });
    if (req.url === "/" || req.headers.accept?.includes("text/html")) {
      const html = await vite.transformIndexHtml(
        req.url,
        (await readFile(resolve("apps/web/index.html"), "utf8")).replace(
          "__SESSION_TOKEN__",
          token,
        ),
      );
      reply.type("text/html").send(html);
    } else {
      reply.hijack();
      vite.middlewares(req.raw, reply.raw, () => {
        reply.raw.statusCode = 404;
        reply.raw.end("Not found");
      });
    }
  });
}
await app.listen({ host: "127.0.0.1", port });
console.log(`Private Skill Evaluator → http://127.0.0.1:${port}`);
console.log(
  "Local workspace · API keys remain in process memory · inference only on Run",
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, async () => {
    await app.close();
    process.exit(0);
  });

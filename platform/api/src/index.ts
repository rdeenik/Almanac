import { Hono } from "hono";

type Env = { ASSETS: Fetcher };
const app = new Hono<{ Bindings: Env }>();
app.get("/health", (c) => c.json({ ok: true, worker: "almanac-registry" }));
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));
export default app;

import { Hono } from "hono";

const app = new Hono();
app.get("/health", (c) => c.json({ ok: true, worker: "almanac-registry" }));
export default app;

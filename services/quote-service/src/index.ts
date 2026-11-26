import { Hono } from "hono";

const app = new Hono();
app.get("/health", (c) => c.json({ ok: true, worker: "sales-quote" }));
export default app;

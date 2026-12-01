// Frozen files: catalogs, package tarballs and indexes, skills, the manifest schema. Every route here needs a caller
// (requireCaller("download") in index.ts), so responses are private: no shared cache may keep them.
import { Hono } from "hono";
import { assetsFileSource, substitute, Frozen } from "@almanac/core";
import type { Env } from "./env.js";
import { zip } from "./zip.js";
import type { Vars } from "./middleware.js";

type H = { Bindings: Env; Variables: Vars };
export const files = new Hono<H>();
const base = (env: Env) => env.PLATFORM_URL.replace(/\/$/, "");
export const frozenFor = (env: Env) => new Frozen(assetsFileSource(env.ASSETS), base(env));
const IMMUTABLE = "private, max-age=31536000, immutable";
const SHORT = "private, max-age=300";
const json = (body: unknown, cache: string) => new Response(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache } });

// Raw staged files carry the {{PLATFORM_URL}} token; they are only served through the routes below.
files.all("/_files/*", (c) => c.json({ error: "not_found" }, 404));

// Latest minor of a major. This URL is the catalog ID.
files.get("/a2ui/catalogs/:name/:major{v[0-9]+}/catalog.json", async (c) => {
  const doc = await frozenFor(c.env).catalog(c.req.param("name"), Number(c.req.param("major").slice(1)));
  return doc ? json(doc, SHORT) : c.json({ error: "not_found", message: "No such catalog" }, 404);
});
// One frozen version.
files.get("/a2ui/catalogs/:name/:major{v[0-9]+}/:version{[0-9]+\\.[0-9]+}/catalog.json", async (c) => {
  const doc = await frozenFor(c.env).catalog(c.req.param("name"), Number(c.req.param("major").slice(1)), c.req.param("version"));
  return doc ? json(doc, IMMUTABLE) : c.json({ error: "not_found", message: "No such catalog version" }, 404);
});

files.get("/packages/:pkg{[a-z0-9-]+}/index.json", async (c) => {
  const idx = await frozenFor(c.env).packageIndex(c.req.param("pkg"));
  return idx ? json(idx, SHORT) : c.json({ error: "not_found" }, 404);
});
files.get("/packages/:pkg{[a-z0-9-]+}/:file{[0-9]+\\.[0-9]+\\.[0-9]+\\.tgz}", async (c) => {
  const bytes = await assetsFileSource(c.env.ASSETS).bytes(`published/${c.req.param("pkg")}/${c.req.param("file")}`);
  if (!bytes) return c.json({ error: "not_found" }, 404);
  return new Response(bytes, { headers: { "content-type": "application/gzip", "cache-control": IMMUTABLE, "content-disposition": `attachment; filename="${c.req.param("pkg")}-${c.req.param("file")}"` } });
});

files.get("/schemas/service/v1.json", async (c) => {
  const t = await assetsFileSource(c.env.ASSETS).text("schemas/service-manifest.schema.json");
  return t ? new Response(substitute(t, base(c.env)), { headers: { "content-type": "application/schema+json", "cache-control": SHORT } }) : c.json({ error: "not_found" }, 404);
});

// Skills, with {{PLATFORM_URL}} replaced by this registry's public URL at request time.
const SKILL = /^[a-z0-9-]+$/;
async function skillText(env: Env, name: string) {
  if (!SKILL.test(name)) return null;
  const t = await assetsFileSource(env.ASSETS).text(`skills/${name}/SKILL.md`);
  return t == null ? null : substitute(t, base(env));
}
files.get("/skills/index.json", async (c) => {
  const t = await assetsFileSource(c.env.ASSETS).text("skills/index.json");
  if (!t) return c.json({ error: "not_found" }, 404);
  const idx = JSON.parse(t) as { skills: { name: string }[] };
  return json({ skills: idx.skills.map((s) => ({ ...s, markdown: `${base(c.env)}/skills/${s.name}/SKILL.md`, zip: `${base(c.env)}/skills/${s.name}.zip` })) }, SHORT);
});
files.get("/skills/:name/SKILL.md", async (c) => {
  const t = await skillText(c.env, c.req.param("name"));
  return t ? new Response(t, { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": SHORT } }) : c.json({ error: "not_found" }, 404);
});
files.get("/skills/:file{[a-z0-9-]+\\.zip}", async (c) => {
  const name = c.req.param("file").replace(/\.zip$/, "");
  const t = await skillText(c.env, name);
  if (!t) return c.json({ error: "not_found" }, 404);
  const body = zip([{ name: `${name}/SKILL.md`, data: new TextEncoder().encode(t) }]);
  return new Response(body, { headers: { "content-type": "application/zip", "cache-control": SHORT, "content-disposition": `attachment; filename="${name}.zip"` } });
});

// Skills over the MCP Skills extension (SEP-2640): list, get and read through the SDK's own host client, which
// checks every file against the server's digests, plus the plain resources fallback for older clients.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { buildServer, skillCatalog } from "../src/mcp.js";
import type { Env } from "../src/env.js";

const root = resolve(__dirname, "../../..");
// The deployed assets: /_files/<path> serves the repo's skills folder.
const ASSETS = { fetch: async (r: Request) => {
  const path = new URL(r.url).pathname.replace(/^\/_files\//, "");
  try { return new Response(readFileSync(resolve(root, path)), { headers: { "content-type": "text/markdown" } }); }
  catch { return new Response("not found", { status: 404 }); }
} } as unknown as Fetcher;
const env = { PLATFORM_URL: "https://almanac.test", ASSETS, DB: {} } as unknown as Env;

async function connect() {
  const skills = await skillCatalog(env, { strict: true });
  const server = buildServer(env, {} as ExecutionContext, skills);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe("Almanac skills over MCP", () => {
  it("lists both skills with digests and serves them verified, with this host filled in", async () => {
    const client = await connect();
    const sc = new SkillsClient(client);
    expect(sc.supported).toBe(true);
    const { skills } = await sc.list();
    expect(skills.map((s) => s.uri).sort()).toEqual(["skill://build-with-purplestar-services/SKILL.md", "skill://publish-a-purplestar-service/SKILL.md"]);
    for (const s of skills) {
      expect(s.frontmatter.description.length).toBeGreaterThan(50);
      const file = await sc.read(s);
      expect(file.verified).toBe(true);
      expect(file.text).toContain("https://almanac.test");
      expect(file.text).not.toContain("{{PLATFORM_URL}}");
    }
    expect((await sc.get("skill://build-with-purplestar-services/SKILL.md")).cacheScope ?? "private").toBe("private");
  });

  it("still offers the skill files as plain resources to clients without the extension", async () => {
    const client = await connect();
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(expect.arrayContaining(["skill://publish-a-purplestar-service/SKILL.md"]));
    const read = await client.readResource({ uri: "skill://publish-a-purplestar-service/SKILL.md" });
    expect((read.contents[0] as { text: string }).text).toMatch(/^---\nname: publish-a-purplestar-service/);
  });
});

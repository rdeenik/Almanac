// Who is calling. Nothing on the registry is anonymous except the OAuth plumbing (token endpoint, metadata, JWKS,
// client registration), /health, and the builder sign-in page (behind its own Cloudflare Access application).
//
// Accepted, in this order:
//   Authorization: Bearer bld_…   a builder key                          -> builder
//   Authorization: Bearer svc_…   a service's registration key           -> service
//   Authorization: Bearer app_…   an app's (or service's) client secret  -> app / service   (npm installs in CI)
//   Authorization: Bearer <JWT>   an access token Almanac issued          -> app / service
//   Cloudflare Access session      people in a browser (read requests only) -> builder (email of an active builder)
// A bearer credential that doesn't verify is refused outright; it never falls back to the browser session.
import { parseBearer, accessIdentity } from "@purplestar/auth";
import { verifyBuilder, type Registry } from "@almanac/core";
import type { Env } from "./env.js";
import { verifyOwnToken } from "./keys.js";

export type Principal =
  | { kind: "builder"; id: string; via: "key" | "browser"; actor: string }
  | { kind: "app" | "service"; id: string; via: "secret" | "token" | "registration-key"; actor: string };

export type AuthResult = { ok: true; principal: Principal } | { ok: false; reason: string; bearer: boolean };

const builderP = (id: string, via: "key" | "browser"): Principal => ({ kind: "builder", id, via, actor: `builder:${id}` });

export async function authenticate(req: Request, env: Env, registry: Registry): Promise<AuthResult> {
  const bearer = parseBearer(req.headers.get("authorization"));
  if (bearer) {
    const refused = (reason: string): AuthResult => ({ ok: false, reason, bearer: true });
    if (bearer.startsWith("bld_")) {
      const b = await verifyBuilder(registry, bearer);
      return b ? { ok: true, principal: builderP(b.builderId, "key") } : refused("This builder key isn't valid (revoked, expired, or the builder is suspended).");
    }
    if (bearer.startsWith("svc_")) {
      const cred = await registry.verifyCredential(bearer, ["service_registration"]);
      const svc = cred ? await registry.getService(cred.subject_id) : null;
      return svc && svc.status === "active" ? { ok: true, principal: { kind: "service", id: svc.id, via: "registration-key", actor: `svc:${svc.id}` } } : refused("This registration key isn't valid, or its service is suspended.");
    }
    if (bearer.startsWith("app_")) {
      const cred = await registry.verifyCredential(bearer, ["app", "service"]);
      const client = cred ? await registry.getClient(cred.subject_id) : null;
      if (!client || client.status !== "active") return refused("This client secret isn't valid, or its app is suspended.");
      return { ok: true, principal: { kind: client.type, id: client.id, via: "secret", actor: `${client.type === "service" ? "svc" : "app"}:${client.id}` } };
    }
    const t = await verifyOwnToken(env, bearer);
    const m = t ? /^(app|svc):(.+)$/.exec(t.sub) : null;
    const client = m ? await registry.getClient(m[2]) : null;
    if (!m || !client || client.status !== "active") return refused("This access token isn't valid here.");
    return { ok: true, principal: { kind: client.type, id: client.id, via: "token", actor: t!.sub } };
  }
  // People in a browser: the Cloudflare Access session of an active builder. Reads only (the cookie also rides along
  // on cross-site requests, so it never authorizes a change).
  if (req.method !== "GET" && req.method !== "HEAD") return { ok: false, reason: "Send a credential: Authorization: Bearer <builder key, client secret, registration key or access token>.", bearer: false };
  const builders = (await registry.listBuilders()).filter((b) => b.status === "active");
  const who = await accessIdentity(req, {
    environment: env.ENVIRONMENT, teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD_WEB, allowlist: builders.map((b) => b.email).join(","),
    devEmail: env.DEV_BUILDER_EMAIL, what: "Almanac", cookie: true,
  });
  const b = who.ok ? builders.find((x) => x.email.toLowerCase() === who.email) : undefined;
  if (!b) return { ok: false, reason: who.ok ? "This email isn't an active Almanac builder." : `Sign in to Almanac, or send a credential (Authorization: Bearer …). ${who.reason}`, bearer: false };
  return { ok: true, principal: builderP(b.id, "browser") };
}

import { issueToken, parseBasicAuth, type SigningKey } from "@purplestar/auth";
import type { Registry } from "./registry.js";

/** OAuth 2.0 error response (RFC 6749 §5.2). */
export const oauthError = (status: number, error: string, description: string) =>
  new Response(JSON.stringify({ error, error_description: description }), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...(status === 401 ? { "www-authenticate": 'Basic realm="almanac"' } : {}) },
  });

/**
 * POST /oauth/token, client credentials grant with HTTP Basic client authentication.
 * The persona is bound to the client: a request naming any other persona is refused.
 */
export async function handleTokenRequest(req: Request, deps: { registry: Registry; key: SigningKey; issuer: string }): Promise<Response> {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("application/x-www-form-urlencoded")) return oauthError(400, "invalid_request", "Use application/x-www-form-urlencoded");
  const form = new URLSearchParams(await req.text());
  if (form.get("grant_type") !== "client_credentials") return oauthError(400, "unsupported_grant_type", "Only client_credentials is supported");
  if (form.has("client_secret")) return oauthError(400, "invalid_request", "Send client credentials with HTTP Basic, not in the body");

  const basic = parseBasicAuth(req.headers.get("authorization"));
  if (!basic) return oauthError(401, "invalid_client", "HTTP Basic client authentication required");
  const client = await deps.registry.getClient(basic.id);
  const credType = client?.type === "service" ? "service" : "app";
  const cred = client && client.status === "active" ? await deps.registry.verifyCredential(basic.secret, [credType], client.id) : null;
  if (!client || !cred) return oauthError(401, "invalid_client", "Unknown client or bad secret");

  const requestedPersona = form.get("persona");
  if (requestedPersona && requestedPersona !== client.persona) {
    await deps.registry.audit(cred.prefix, "token.refused", client.id, { reason: "persona", requested: requestedPersona });
    return oauthError(400, "invalid_request", `Persona is bound to the client (${client.persona}); ${requestedPersona} can't be requested`);
  }
  const requested = (form.get("scope") ?? "").split(/\s+/).filter(Boolean);
  const notAllowed = requested.filter((s) => !client.scopes.includes(s));
  if (notAllowed.length) {
    await deps.registry.audit(cred.prefix, "token.refused", client.id, { reason: "scope", scopes: notAllowed });
    return oauthError(400, "invalid_scope", `Scope not granted to this client: ${notAllowed.join(" ")}`);
  }
  const scopes = requested.length ? requested : client.scopes;
  const audienceParam = form.getAll("audience");
  const audiences = audienceParam.length ? client.audiences.filter((a) => audienceParam.includes(a)) : client.audiences;
  if (audienceParam.length && audiences.length !== audienceParam.length) return oauthError(400, "invalid_target", "Audience not granted to this client");

  const { token, claims } = await issueToken(deps.key, deps.issuer, { sub: `${client.type === "service" ? "svc" : "app"}:${client.id}`, persona: client.persona, audiences }, scopes);
  await deps.registry.audit(cred.prefix, "token.issue", client.id, { scope: claims.scope, aud: claims.aud, persona: claims.persona, jti: claims.jti });
  return new Response(
    JSON.stringify({ access_token: token, token_type: "Bearer", expires_in: claims.exp - claims.iat, scope: claims.scope }),
    { headers: { "content-type": "application/json", "cache-control": "no-store", pragma: "no-cache" } },
  );
}

export function authServerMetadata(issuer: string) {
  return {
    issuer,
    token_endpoint: `${issuer}/oauth/token`,
    jwks_uri: `${issuer}/.well-known/jwks.json`,
    grant_types_supported: ["client_credentials"],
    token_endpoint_auth_methods_supported: ["client_secret_basic"],
    token_endpoint_auth_signing_alg_values_supported: ["ES256"],
    scopes_supported: ["quote:read", "quote:write", "agent:chat", "demo:reset"],
    response_types_supported: [],
    service_documentation: `${issuer}/`,
  };
}

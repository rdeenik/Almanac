// Writes .dev.vars for each Worker with local URLs. Later phases add the local signing key and local clients.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const L = (port) => `http://localhost:${port}`;

export async function bootstrapLocal({ root }) {
  const platform = L(8787);
  const common = { PLATFORM_URL: platform, ENVIRONMENT: "development" };
  const vars = {
    "platform/api": { ...common, SERVICE_BINDINGS: "localhost:8791=SALES_QUOTE,localhost:8792=SALES_AGENT" },
    "platform/admin": { ...common, DEV_ADMIN_EMAIL: "dev@localhost", ADMIN_EMAILS: "dev@localhost" },
    "services/quote-service": { ...common, PUBLIC_URL: L(8791), TOKEN_ISSUER: platform, JWKS_URL: `${platform}/.well-known/jwks.json` },
    "services/agent-service": { ...common, PUBLIC_URL: L(8792), TOKEN_ISSUER: platform, JWKS_URL: `${platform}/.well-known/jwks.json` },
    "portals/partner-portal": { ...common, TOKEN_ENDPOINT: `${platform}/oauth/token` },
    "portals/seller-portal": { ...common, TOKEN_ENDPOINT: `${platform}/oauth/token` },
  };
  for (const [dir, v] of Object.entries(vars)) writeDevVars(resolve(root, dir), v);
}

export function writeDevVars(dir, vars) {
  const body = Object.entries(vars).map(([k, v]) => `${k}=${JSON.stringify(String(v))}`).join("\n") + "\n";
  writeFileSync(resolve(dir, ".dev.vars"), body, { mode: 0o600 });
}

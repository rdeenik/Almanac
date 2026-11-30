// Admin identity: Cloudflare Access JWT plus the ADMIN_EMAILS allowlist. The check itself is shared with the
// seller portal and lives in @purplestar/auth.
import { accessIdentity, accessDevBypassActive, type AccessIdentity } from "@purplestar/auth";
import type { JWTVerifyGetKey } from "jose";

export interface AccessEnv {
  ENVIRONMENT: string;
  /** e.g. https://<team>.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN: string;
  /** The Access application's AUD tag. */
  ACCESS_AUD: string;
  /** Secret: comma-separated allowlist. */
  ADMIN_EMAILS: string;
  /** Local dev only. Ignored unless ENVIRONMENT is "development" AND the request host is localhost. */
  DEV_ADMIN_EMAIL?: string;
}

export type AdminIdentity = AccessIdentity;
export { parseAllowlist } from "@purplestar/auth";

export const devBypassActive = (env: Pick<AccessEnv, "ENVIRONMENT" | "DEV_ADMIN_EMAIL">, url: URL) =>
  accessDevBypassActive({ environment: env.ENVIRONMENT, devEmail: env.DEV_ADMIN_EMAIL }, url);

export const adminIdentity = (req: Request, env: AccessEnv, getKey?: JWTVerifyGetKey): Promise<AdminIdentity> =>
  accessIdentity(req, { environment: env.ENVIRONMENT, teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD, allowlist: env.ADMIN_EMAILS, devEmail: env.DEV_ADMIN_EMAIL, what: "Almanac admin" }, getKey);
